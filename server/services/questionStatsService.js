import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 키오스크에 들어온 질문 기록 (인물별 TOP 10, RAG 미적중 질문 파악용)
const LOG_PATH = path.join(__dirname, '../data/question_log.json');
const MAX_RECORDS = 20000;

let records = null;
let saveTimer = null;

function load() {
  if (records) return records;
  try {
    records = JSON.parse(fs.readFileSync(LOG_PATH, 'utf-8'));
    if (!Array.isArray(records)) records = [];
  } catch (e) {
    records = [];
  }
  return records;
}

// 질문이 몰려도 디스크 쓰기는 0.5초에 한 번만 (원자적 교체로 파일 손상 방지)
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      const tmp = LOG_PATH + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(records, null, 2), 'utf-8');
      fs.renameSync(tmp, LOG_PATH);
    } catch (e) {
      console.warn('[Question Stats] 저장 실패:', e.message);
    }
  }, 500);
}

/**
 * 같은 질문을 하나로 묶기 위한 키: 공백·문장부호·끝맺음 차이("~요", "?")는 무시
 */
export function normalizeQuestion(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\w가-힣]/g, '')
    .replace(/(인가요|했나요|하셨나요|셨나요|나요|까요|세요|해주세요|주세요|요)$/u, '');
}

/**
 * 질문 1건 기록
 * outcome: preset(사료 프리셋 영상) | preset_generated | cache | llm | webrtc | refusal
 * ragHit : 사료(RAG) 문서에 확실히 매칭되었는지
 */
export function logQuestion({ figureId, query, outcome, ragHit, ragTopic = null, ragScore = null, videoUrl = null, audioUrl = null, speechText = null }) {
  if (!figureId || !query) return;
  const list = load();
  list.push({
    ts: new Date().toISOString(),
    figureId,
    query: String(query).trim().slice(0, 300),
    key: normalizeQuestion(query),
    outcome,
    ragHit: Boolean(ragHit),
    ragTopic,
    ragScore,
    videoUrl,
    audioUrl,
    speechText: speechText ? String(speechText).slice(0, 1000) : null
  });
  if (list.length > MAX_RECORDS) list.splice(0, list.length - MAX_RECORDS);
  scheduleSave();
}

// 같은 key 끼리 묶어서 집계 (대표 문장 = 가장 많이 쓰인 표현)
function groupByQuestion(items) {
  const groups = new Map();
  for (const r of items) {
    if (!r.key) continue;
    let g = groups.get(r.key);
    if (!g) {
      g = { key: r.key, figureId: r.figureId, count: 0, variants: new Map(), lastAskedAt: r.ts, ragHit: false, outcomes: {}, lastVideoUrl: null, lastAudioUrl: null, lastSpeechText: null };
      groups.set(r.key, g);
    }
    g.count += 1;
    g.variants.set(r.query, (g.variants.get(r.query) || 0) + 1);
    if (r.ts > g.lastAskedAt) g.lastAskedAt = r.ts;
    if (r.ragHit) g.ragHit = true;
    g.outcomes[r.outcome] = (g.outcomes[r.outcome] || 0) + 1;
    if (r.videoUrl) g.lastVideoUrl = r.videoUrl;
    if (r.audioUrl) g.lastAudioUrl = r.audioUrl;
    if (r.speechText) g.lastSpeechText = r.speechText;
  }
  return [...groups.values()].map(g => ({
    key: g.key,
    figureId: g.figureId,
    question: [...g.variants.entries()].sort((a, b) => b[1] - a[1])[0][0],
    count: g.count,
    lastAskedAt: g.lastAskedAt,
    ragHit: g.ragHit,
    outcomes: g.outcomes,
    lastVideoUrl: g.lastVideoUrl,
    lastAudioUrl: g.lastAudioUrl,
    lastSpeechText: g.lastSpeechText
  }));
}

function sortByPopularity(a, b) {
  return b.count - a.count || (b.lastAskedAt > a.lastAskedAt ? 1 : -1);
}

/**
 * 인물별 가장 많이 들어온 질문 TOP N (거절된 질문 제외)
 */
export function getTopQuestions(figureId, limit = 10) {
  const items = load().filter(r => r.figureId === figureId && r.outcome !== 'refusal');
  return groupByQuestion(items).sort(sortByPopularity).slice(0, limit);
}

/**
 * RAG(사료 문서)에 걸리지 않은 질문 목록 — LLM 이 즉석에서 답한 질문들
 */
export function getRagMissQuestions(figureId = null) {
  const items = load().filter(r => (!figureId || r.figureId === figureId) && r.outcome !== 'refusal');
  return groupByQuestion(items).filter(g => !g.ragHit).sort(sortByPopularity);
}

export function getQuestionSummary() {
  const items = load();
  const byFigure = {};
  for (const r of items) {
    const f = (byFigure[r.figureId] ||= { total: 0, ragHit: 0, ragMiss: 0, refusal: 0 });
    f.total += 1;
    if (r.outcome === 'refusal') f.refusal += 1;
    else if (r.ragHit) f.ragHit += 1;
    else f.ragMiss += 1;
  }
  return { total: items.length, byFigure };
}
