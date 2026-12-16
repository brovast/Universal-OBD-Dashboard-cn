// Direção da viagem e quadro Desempenho: os mesmos nomes do app (Histórico → Resumo e Ajustes → Desempenho).

export const DRIVE_EVENTS = { 1: '急刹车', 2: '急加速', 3: '急转弯', 4: '碰撞' };

const nf = (v, digits = 0) => (typeof v === 'number' && Number.isFinite(v)
  ? v.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits }) : '—');

/** Motivos da nota: [chave do desconto, nome, texto do valor]. */
export const DRIVE_MOTIVES = [
  ['rpa', '急加速', (s) => `RPA ${nf(s.rpa, 2)} m/s²`],
  ['idle', '怠速停留', (s) => `占 ${nf(s.idlePct)}% 的时间`],
  ['rpm', '高转速', (s) => `占行驶时间 ${nf(s.highRpmPct)}%`],
  ['events', '剧烈事件', (s) => nf(s.events)],
  ['kml', '油耗高于平时', (s) => `低于中位数 ${nf(typeof s.kmlDiffPct === 'number' ? -s.kmlDiffPct : null)}%`],
];

/** "0-100" → "0 a 100 km/h"; "100-0" é a frenagem. */
export const runLabel = (band) => `${String(band).replace('-', ' 至 ')} km/h`;

const clock = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'America/Sao_Paulo' });
const day = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' });

/** Faixa de cor da nota: verde a partir de 80, amarela a partir de 60, vermelha abaixo. */
const toneOf = (score) => (score >= 80 ? 'success' : score >= 60 ? 'warning' : 'danger');

/** Página da viagem: nota com os motivos (maior desconto primeiro), lista de eventos e corridas medidas. */
export function buildDriving(d) {
  if (!d) return null;
  const s = d.score;
  const score = s && typeof s.score === 'number' ? {
    value: s.score,
    tone: toneOf(s.score),
    motives: DRIVE_MOTIVES
      .map(([key, name, value]) => ({ key, name, value: value(s), minus: s.penalties?.[key] ?? 0 }))
      .filter((m) => m.minus >= 0.5)
      .sort((a, b) => b.minus - a.minus),
  } : null;
  const events = (d.events ?? []).map((e) => ({
    time: clock.format(new Date(e.t)), type: e.type, label: DRIVE_EVENTS[e.type] ?? '—', g: e.g, kmh: e.kmh,
  }));
  const runs = (d.runs ?? []).map((r) => ({ label: runLabel(r.band), brake: r.band === '100-0', s: r.s, m: r.m }));
  if (!score && !events.length && !runs.length) return null;
  // Nota e corridas lado a lado quando há as duas (cards alinhados); sozinha, a linha inteira
  const col = score && runs.length ? 'col-12 col-lg-6' : 'col-12';
  return { score, events, runs, col, side: Boolean(score || runs.length) };
}

/** Quadro Desempenho do veículo: uma linha por faixa, com a melhor e a última corrida. */
export function buildPerformance(p) {
  const rows = (p?.bands ?? []).map((b) => {
    const pick = (r) => (r ? { s: r.s, m: r.m, date: day.format(new Date(r.t)), tripId: r.tripId } : null);
    return { label: runLabel(b.band), brake: b.band === '100-0', count: b.count, best: pick(b.best), last: pick(b.last) };
  });
  return { rows, any: rows.some((r) => r.count > 0) };
}
