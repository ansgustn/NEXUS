import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { spawn, execSync } from 'child_process';
import { fileURLToPath } from 'url';
import { generateAudioFromText } from './ttsService.js';
import { replaceCachedVideo } from './cacheService.js';
import { normalizeQuestion } from './questionStatsService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * RAG(사료)에 걸리지 않아 즉석 LLM + Wav2Lip 으로 답한 질문을,
 * LTX-2.3 (batch_ltx_preset_generator.py) 로 다시 렌더링해 고품질 영상으로 교체한다.
 * 한 번에 하나씩 순서대로 처리한다 (ComfyUI GPU 1대 기준).
 */
const STATE_PATH = path.join(__dirname, '../data/ltx_upgrades.json');
const PUBLIC_DIR = path.join(__dirname, '../../client/public');
const SCRIPT_PATH = path.join(__dirname, '../scripts/batch_ltx_preset_generator.py');
const TASKS_DIR = path.join(__dirname, '../data/ltx_tasks');
const LOG_DIR = path.join(__dirname, '../data');

let jobs = null;
let running = false;
let pythonCmd = null;

function loadJobs() {
  if (jobs) return jobs;
  try {
    jobs = JSON.parse(fs.readFileSync(STATE_PATH, 'utf-8'));
  } catch (e) {
    jobs = {};
  }
  // 서버가 렌더링 도중 꺼졌던 작업은 다시 대기열로
  for (const j of Object.values(jobs)) {
    if (j.status === 'running') j.status = 'queued';
  }
  return jobs;
}

function saveJobs() {
  try {
    const tmp = STATE_PATH + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(jobs, null, 2), 'utf-8');
    fs.renameSync(tmp, STATE_PATH);
  } catch (e) {
    console.warn('[LTX Upgrade] 상태 저장 실패:', e.message);
  }
}

const jobId = (figureId, key) => `${figureId}::${key}`;

// LTX 생성기는 cv2 / torch / numpy 가 필요하다: 그 패키지가 있는 Python 을 고른다
function resolvePython() {
  if (pythonCmd) return pythonCmd;
  for (const cand of [process.env.LTX_PYTHON, 'python', 'py'].filter(Boolean)) {
    try {
      execSync(`"${cand}" -c "import cv2, torch, numpy, PIL"`, { stdio: 'ignore' });
      return (pythonCmd = cand);
    } catch (e) {}
  }
  return null;
}

export function getUpgradeJobs() {
  return Object.values(loadJobs());
}

export function getUpgradeJob(figureId, question) {
  return loadJobs()[jobId(figureId, normalizeQuestion(question))] || null;
}

/**
 * 질문을 LTX-2.3 업그레이드 대기열에 넣는다.
 * speechText 는 질문 로그에 남은 최근 답변, audioUrl 은 그 답변 음성 (없으면 새로 합성)
 */
export function enqueueUpgrade({ figure, question, speechText, audioUrl }) {
  const key = normalizeQuestion(question);
  if (!key) throw new Error('질문이 비어 있습니다.');
  if (!speechText) throw new Error('이 질문에는 기록된 답변 문장이 없어 영상을 만들 수 없습니다. 키오스크에서 한 번 더 질문해 주세요.');

  const all = loadJobs();
  const id = jobId(figure.id, key);
  const existing = all[id];
  if (existing && (existing.status === 'queued' || existing.status === 'running')) return existing;

  const hash = crypto.createHash('md5').update(id).digest('hex').slice(0, 10);
  all[id] = {
    id,
    figureId: figure.id,
    key,
    question,
    speechText,
    audioUrl: audioUrl || null,
    docId: `q-${figure.id}-${hash}`,
    videoUrl: `/videos/ltx_q_${figure.id}_${hash}.mp4`,
    status: 'queued',
    error: null,
    queuedAt: new Date().toISOString(),
    finishedAt: null
  };
  saveJobs();
  processQueue();
  return all[id];
}

async function ensureAudio(job) {
  if (job.audioUrl && fs.existsSync(path.join(PUBLIC_DIR, job.audioUrl.replace(/^\//, '')))) return job.audioUrl;
  const figures = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/figures.json'), 'utf-8'));
  const figure = figures.find(f => f.id === job.figureId);
  const res = await generateAudioFromText(job.speechText, figure?.voiceProfile, job.figureId);
  if (!res?.audioUrl) throw new Error('답변 음성을 합성하지 못했습니다 (edge-tts 설치 확인).');
  return res.audioUrl;
}

function runGenerator(job) {
  return new Promise((resolve, reject) => {
    const py = resolvePython();
    if (!py) return reject(new Error('LTX 생성기에 필요한 Python 패키지(cv2, torch, numpy, pillow)가 있는 Python 을 찾지 못했습니다. .env 의 LTX_PYTHON 으로 지정할 수 있습니다.'));

    fs.mkdirSync(TASKS_DIR, { recursive: true });
    const tasksFile = path.join(TASKS_DIR, `${job.docId}.json`);
    fs.writeFileSync(tasksFile, JSON.stringify([{
      id: job.docId,
      figureId: job.figureId,
      topic: job.question,
      speechTemplate: job.speechText,
      audioUrl: job.audioUrl,
      videoUrl: job.videoUrl
    }], null, 2), 'utf-8');

    const logPath = path.join(LOG_DIR, `ltx_upgrade_log_${new Date().toISOString().slice(0, 10)}.txt`);
    const logStream = fs.createWriteStream(logPath, { flags: 'a' });
    logStream.write(`\n===== ${new Date().toISOString()} ${job.figureId} "${job.question}" -> ${job.videoUrl}\n`);

    const child = spawn(py, [SCRIPT_PATH, '--tasks-file', tasksFile, '--keep-idle'], {
      cwd: path.join(__dirname, '../..'),
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      windowsHide: true
    });
    child.stdout.pipe(logStream, { end: false });
    child.stderr.pipe(logStream, { end: false });
    child.on('error', (err) => { logStream.end(); reject(err); });
    child.on('close', (code) => {
      logStream.end();
      try { fs.unlinkSync(tasksFile); } catch (e) {}
      const outPath = path.join(PUBLIC_DIR, job.videoUrl.replace(/^\//, ''));
      if (code === 0 && fs.existsSync(outPath) && fs.statSync(outPath).size > 100000) resolve();
      else reject(new Error(`LTX 렌더링 실패 (exit ${code}). 로그: server/data/${path.basename(logPath)} — ComfyUI(포트 8188) 실행 여부를 확인하세요.`));
    });
  });
}

async function processQueue() {
  if (running) return;
  const next = Object.values(loadJobs()).find(j => j.status === 'queued');
  if (!next) return;
  running = true;
  next.status = 'running';
  next.startedAt = new Date().toISOString();
  next.error = null;
  saveJobs();
  console.log(`🎬 [LTX Upgrade] 고품질 재렌더링 시작: ${next.figureId} "${next.question}"`);
  try {
    next.audioUrl = await ensureAudio(next);
    saveJobs();
    await runGenerator(next);
    // 같은 질문(표현 차이 포함)의 캐시 영상을 LTX 영상으로 교체 → 다음 질문부터 고품질 영상이 바로 재생된다
    replaceCachedVideo({
      figureId: next.figureId,
      question: next.question,
      matchesQuestion: (q) => normalizeQuestion(q) === next.key,
      speechText: next.speechText,
      audioUrl: next.audioUrl,
      videoUrl: next.videoUrl,
      engine: 'LTX-2.3'
    });
    next.status = 'done';
    console.log(`✅ [LTX Upgrade] 완료: ${next.videoUrl}`);
  } catch (err) {
    next.status = 'failed';
    next.error = err.message;
    console.warn(`⚠️ [LTX Upgrade] 실패: ${err.message}`);
  } finally {
    next.finishedAt = new Date().toISOString();
    saveJobs();
    running = false;
    setImmediate(processQueue);
  }
}

// 서버 시작 시 남아 있던 대기 작업 이어서 처리
setTimeout(processQueue, 3000);
