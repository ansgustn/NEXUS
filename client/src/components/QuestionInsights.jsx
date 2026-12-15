import React, { useEffect, useState, useCallback } from 'react';

// 운영자용 질문 통계: 인물별 TOP 10, RAG(사료) 미적중 질문, LTX-2.3 고품질 영상 업그레이드
const STATUS_LABEL = {
  queued: { text: 'LTX 대기 중', color: '#facc15' },
  running: { text: 'LTX 렌더링 중…', color: '#60a5fa' },
  done: { text: 'LTX-2.3 적용됨', color: '#34d399' },
  failed: { text: '실패', color: '#f87171' }
};

const OUTCOME_LABEL = {
  preset: '사료 영상',
  preset_generated: '사료+Wav2Lip',
  cache: '캐시',
  llm: 'LLM+Wav2Lip',
  webrtc: 'WebRTC'
};

function formatTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const cell = { padding: '7px 8px', borderBottom: '1px solid rgba(255,255,255,0.06)', fontSize: '0.8rem', verticalAlign: 'top' };
const head = { ...cell, color: 'var(--text-muted)', fontWeight: 700, fontSize: '0.74rem', textAlign: 'left', whiteSpace: 'nowrap' };

export default function QuestionInsights() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const [busyKey, setBusyKey] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/questions/insights');
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '불러오기 실패');
      setData(json);
      setError(null);
      setActiveId(prev => prev || json.figures[0]?.id || null);
    } catch (e) {
      setError(`질문 통계를 불러오지 못했습니다: ${e.message}`);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // LTX 작업이 진행 중이면 5초마다 상태 갱신
  const hasActiveJob = data?.figures.some(f => f.ragMiss.some(q => q.ltx && (q.ltx.status === 'queued' || q.ltx.status === 'running')));
  useEffect(() => {
    if (!hasActiveJob) return;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [hasActiveJob, load]);

  const requestUpgrade = async (figureId, question, key) => {
    setBusyKey(key);
    try {
      const res = await fetch('/api/questions/ltx-upgrade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ figureId, question })
      });
      const json = await res.json();
      if (!json.success) alert(json.error || '요청 실패');
      await load();
    } finally {
      setBusyKey(null);
    }
  };

  if (error) return <div style={{ padding: 24, color: '#f87171' }}>{error}</div>;
  if (!data) return <div style={{ padding: 24, color: 'var(--text-sub)' }}>질문 통계를 불러오는 중…</div>;

  const fig = data.figures.find(f => f.id === activeId) || data.figures[0];
  const sum = data.summary.byFigure[fig?.id] || { total: 0, ragHit: 0, ragMiss: 0, refusal: 0 };
  const answered = sum.ragHit + sum.ragMiss;
  const hitRate = answered ? Math.round((sum.ragHit / answered) * 100) : 0;

  return (
    <div style={{ maxWidth: '1440px', margin: '0 auto', padding: '0 20px 20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: '1.15rem', color: '#fff', fontFamily: 'var(--font-serif)' }}>📊 방문객 질문 통계 (운영자)</h2>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={load} style={btn}>새로고침</button>
          <a href="#/" style={{ ...btn, textDecoration: 'none' }}>← 체험존으로</a>
        </div>
      </div>

      {/* 인물 선택 */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {data.figures.map(f => {
          const s = data.summary.byFigure[f.id];
          const active = f.id === fig?.id;
          return (
            <button key={f.id} type="button" onClick={() => setActiveId(f.id)} style={{
              ...btn,
              borderColor: active ? f.themeColor : 'rgba(255,255,255,0.12)',
              background: active ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.03)',
              color: active ? '#fff' : 'var(--text-sub)'
            }}>
              {f.name} <span style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>({s?.total || 0})</span>
            </button>
          );
        })}
      </div>

      {/* 요약 */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
        {[
          ['전체 질문', sum.total],
          ['사료(RAG) 적중', `${sum.ragHit}건 (${hitRate}%)`],
          ['RAG 미적중', `${sum.ragMiss}건`],
          ['거절(예의/시대착오)', `${sum.refusal}건`]
        ].map(([label, value]) => (
          <div key={label} className="glass-panel" style={{ padding: '10px 14px', borderRadius: 12 }}>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{label}</div>
            <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#fff', marginTop: 2 }}>{value}</div>
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.6fr)', gap: 12, alignItems: 'start' }}>
        {/* TOP 10 */}
        <section className="glass-panel" style={{ padding: '12px 14px', borderRadius: 14 }}>
          <h3 style={sectionTitle}>🔥 많이 들어온 질문 TOP 10</h3>
          {fig.top.length === 0 ? <Empty /> : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={head}>#</th><th style={head}>질문</th><th style={head}>횟수</th><th style={head}>RAG</th></tr></thead>
              <tbody>
                {fig.top.map((q, i) => (
                  <tr key={q.key}>
                    <td style={{ ...cell, color: 'var(--text-muted)' }}>{i + 1}</td>
                    <td style={{ ...cell, color: '#f8fafc' }}>{q.question}</td>
                    <td style={cell}>{q.count}</td>
                    <td style={cell}>{q.ragHit ? <Badge color="#34d399">적중</Badge> : <Badge color="#fb923c">미적중</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {/* RAG 미적중 질문 + LTX 업그레이드 */}
        <section className="glass-panel" style={{ padding: '12px 14px', borderRadius: 14 }}>
          <h3 style={sectionTitle}>🧭 RAG(사료)에 걸리지 않은 질문 ({fig.ragMiss.length})</h3>
          <p style={{ margin: '0 0 8px', fontSize: '0.74rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
            즉석 LLM 답변 + Wav2Lip 영상으로 응답한 질문입니다. <b style={{ color: '#e2e8f0' }}>LTX-2.3 고품질화</b>를 누르면 같은 답변을 LTX-2.3 으로 다시 렌더링해,
            완료 후부터 이 질문에는 고품질 영상이 재생됩니다. (ComfyUI 서버 필요, 한 번에 하나씩 처리)
          </p>
          {fig.ragMiss.length === 0 ? <Empty /> : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr><th style={head}>질문</th><th style={head}>횟수</th><th style={head}>최근</th><th style={head}>응답 방식</th><th style={head}>영상</th></tr>
              </thead>
              <tbody>
                {fig.ragMiss.map(q => {
                  const st = q.ltx && STATUS_LABEL[q.ltx.status];
                  const active = q.ltx && (q.ltx.status === 'queued' || q.ltx.status === 'running');
                  return (
                    <tr key={q.key}>
                      <td style={cell}>
                        <div style={{ color: '#f8fafc' }}>{q.question}</div>
                        {q.lastSpeechText && (
                          <div style={{ color: 'var(--text-muted)', fontSize: '0.72rem', marginTop: 3, lineHeight: 1.45 }}>
                            ↳ {q.lastSpeechText.length > 90 ? `${q.lastSpeechText.slice(0, 90)}…` : q.lastSpeechText}
                          </div>
                        )}
                        {q.ltx?.status === 'failed' && q.ltx.error && (
                          <div style={{ color: '#f87171', fontSize: '0.7rem', marginTop: 3 }}>{q.ltx.error}</div>
                        )}
                      </td>
                      <td style={cell}>{q.count}</td>
                      <td style={{ ...cell, whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>{formatTime(q.lastAskedAt)}</td>
                      <td style={{ ...cell, color: 'var(--text-sub)', fontSize: '0.72rem' }}>
                        {Object.entries(q.outcomes).map(([k, v]) => `${OUTCOME_LABEL[k] || k} ${v}`).join(', ')}
                      </td>
                      <td style={{ ...cell, whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                          {st && <Badge color={st.color}>{st.text}</Badge>}
                          {q.ltx?.status === 'done' && (
                            <a href={q.ltx.videoUrl} target="_blank" rel="noreferrer" style={{ color: '#60a5fa', fontSize: '0.72rem' }}>LTX 영상 보기</a>
                          )}
                          {!q.ltx?.status && q.lastVideoUrl && (
                            <a href={q.lastVideoUrl} target="_blank" rel="noreferrer" style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>현재 영상 보기</a>
                          )}
                          {!active && (
                            <button
                              type="button"
                              disabled={busyKey === q.key || !q.lastSpeechText}
                              title={q.lastSpeechText ? '' : '기록된 답변 문장이 없습니다'}
                              onClick={() => requestUpgrade(fig.id, q.question, q.key)}
                              style={{ ...btn, padding: '4px 10px', fontSize: '0.72rem', color: '#fbbf24', borderColor: 'rgba(251,191,36,0.5)', opacity: q.lastSpeechText ? 1 : 0.4 }}
                            >
                              {q.ltx?.status === 'done' ? 'LTX 다시 렌더링' : q.ltx?.status === 'failed' ? '다시 시도' : 'LTX-2.3 고품질화'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}

const btn = {
  background: 'rgba(255,255,255,0.05)',
  border: '1px solid rgba(255,255,255,0.12)',
  borderRadius: 8,
  padding: '6px 12px',
  color: 'var(--text-sub)',
  fontSize: '0.8rem',
  cursor: 'pointer'
};

const sectionTitle = { margin: '0 0 8px', fontSize: '0.9rem', fontWeight: 700, color: '#fff' };

function Badge({ color, children }) {
  return (
    <span style={{ fontSize: '0.7rem', fontWeight: 700, color, border: `1px solid ${color}55`, background: `${color}1a`, padding: '1px 7px', borderRadius: 6, whiteSpace: 'nowrap' }}>
      {children}
    </span>
  );
}

function Empty() {
  return <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', padding: '6px 2px' }}>아직 기록된 질문이 없습니다.</div>;
}
