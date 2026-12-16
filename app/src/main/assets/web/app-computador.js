'use strict';
/* Computador de bordo (Detalhes) e resumo das viagens (Histórico). Só mostra o que os dados sustentam:
   km/l e médias aparecem com distância e combustível suficientes; o resto fica em "--".
   Os arquivos app-*.js compartilham o escopo global e são carregados em ordem (index.html). */
const PC_ECO = ['节能', '平均', '耗油'];

function pcDuration(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return '--';
  const m = Math.round(seconds / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

function pcLeg(prefix, leg) {
  setNum($(prefix + '-kml'), leg && leg.kmPerL != null ? `${fmt(leg.kmPerL, 1)} km/l` : '--');
  $(prefix + '-sub').textContent = leg
    ? `${fmt(leg.km, 1)} km · ${fmt(leg.liters, 2)} L${leg.cost != null ? ' · ' + brl(leg.cost) : ''}`
    : '--';
}

/** Chamado a cada atualização da captura (app-painel.js). */
function renderComputer(s) {
  const c = s.computer || {};
  const eco = $('pc-eco');
  $('pc-eco-text').textContent = c.ecoBand != null ? PC_ECO[c.ecoBand] : '无读数';
  eco.className = 'eco-pill' + (c.ecoBand != null ? ' eco-' + c.ecoBand : '');

  // Agora: km/l andando; parado com o motor ligado, km/l não existe e vale o L/h
  const moving = c.instantKmPerL != null;
  $('pc-now-value').textContent = moving ? fmt(c.instantKmPerL, 1) : (c.instantLph != null && s.running ? fmt(c.instantLph, 2) : '--');
  $('pc-now-unit').textContent = moving ? 'km/l' : 'L/h';
  const parts = [];
  if (moving && c.instantLph != null) parts.push(`${fmt(c.instantLph, 1)} L/h`);
  if (moving && c.costPerKmNow != null) parts.push(`${brl(c.costPerKmNow)}/km`);
  if (!moving && s.running && c.instantLph != null) parts.push('停车但发动机运转');
  $('pc-now-sub').textContent = parts.join(' · ') || (s.running ? '等待读数' : '未采集');

  pcLeg('pc-trip', c.trip);
  pcLeg('pc-fuel', c.sinceFuelUp);
  pcLeg('pc-a', c.tripA);
  pcLeg('pc-recent', c.recent);
  if (!c.sinceFuelUp) $('pc-fuel-sub').textContent = '请记录一次加油';
  if (!c.tripA) $('pc-a-sub').textContent = '点击“清零”开始';

  setNum($('pc-to-reserve'), c.rangeToReserveKm != null ? `${fmt(c.rangeToReserveKm)} km` : '--');
  setNum($('pc-to-empty'), c.rangeToEmptyKm != null ? `${fmt(c.rangeToEmptyKm)} km` : '--');
  $('pc-range-basis').textContent = c.rangeKmPerL != null ? `按平均 ${fmt(c.rangeKmPerL, 1)} km/l 和当前油箱液位计算。` : '续航估算需要油箱液位和平均油耗。';

  const st = [];
  if (c.movingS) st.push(`行驶 ${pcDuration(c.movingS)}${c.avgMovingKmh != null ? ' · 平均 ' + fmt(c.avgMovingKmh) + ' km/h' : ''}`);
  if (c.idleS) st.push(`怠速 ${pcDuration(c.idleS)} · ${fmt(c.idleFuelL, 2)} L${c.idleCost != null ? ' · ' + brl(c.idleCost) : ''}`);
  if (c.fuelCutKm >= 0.1) st.push(`断油滑行 ${fmt(c.fuelCutKm, 1)} km`);
  if (c.ecoPct) st.push(`绿色 ${fmt(c.ecoPct[0])}% · 中间 ${fmt(c.ecoPct[1])}% · 红色 ${fmt(c.ecoPct[2])}%`);
  $('pc-stats').replaceChildren();
  st.forEach((t) => { const sp = document.createElement('span'); sp.textContent = t; $('pc-stats').appendChild(sp); });
}

holdToConfirm($('pc-reset-a'), () => okOrToast(bridge.resetTripA(), '分段 A 已清零：其平均值从现在开始计算。'));

/** Histórico → Resumo: refeito pelas amostras gravadas da viagem. */
async function showTripSummary(btn) {
  const item = btn.closest('.item');
  let box = item.querySelector('.trip-summary');
  if (box) { box.remove(); return; }
  box = document.createElement('div');
  box.className = 'trip-summary kv small';
  box.textContent = '正在计算…';
  item.appendChild(box);
  const r = parse(await nativeAsync((id) => bridge.getTripSummary(id, Number(btn.dataset.summary))).catch((e) => JSON.stringify({ ok: false, error: e.message })), { ok: false });
  box.replaceChildren();
  if (!r.ok) { box.textContent = r.error || '计算总览失败。'; return; }
  fillTripSummary(box, r);
}

/** Linhas do resumo de uma viagem (Histórico e aviso de fim de viagem). */
function tripSummaryLines(r) {
  const imu = r.imu;
  const g = (v) => fmt(v, 2) + ' g';
  return [
    `${fmt(r.km, 1)} km · ${fmt(r.liters, 2)} L${r.kmPerL != null ? ' · ' + fmt(r.kmPerL, 1) + ' km/l' : ''}`,
    r.cost != null ? `${brl(r.cost)}${r.costPerKm != null ? ' · ' + brl(r.costPerKm) + '/km' : ''}` : null,
    r.durationS != null ? `时长 ${pcDuration(r.durationS)}` : null,
    `行驶 ${pcDuration(r.movingS)}${r.avgMovingKmh != null ? ' · 平均 ' + fmt(r.avgMovingKmh) + ' km/h' : ''}${r.maxSpeedKmh ? ' · 最高 ' + fmt(r.maxSpeedKmh) + ' km/h' : ''}`,
    r.idleS ? `怠速 ${pcDuration(r.idleS)} · ${fmt(r.idleFuelL, 2)} L${r.idleCost != null ? ' · ' + brl(r.idleCost) : ''}` : null,
    r.fuelCutKm >= 0.1 ? `断油滑行 ${fmt(r.fuelCutKm, 1)} km` : null,
    r.ecoPct ? `绿色 ${fmt(r.ecoPct[0])}% · 中间 ${fmt(r.ecoPct[1])}% · 红色 ${fmt(r.ecoPct[2])}%` : null,
    r.maxCoolantC != null ? `发动机最高 ${fmt(r.maxCoolantC)} °C` : null,
    imu ? `最强刹车 ${g(imu.maxBrakeG)} · 起步加速 ${g(imu.maxAccelG)} · 转弯 ${g(imu.maxLateralG)}` : null,
    imu ? (imu.bumps ? `${imu.bumps} ${imu.bumps === 1 ? '处坑洼或冲击' : '处坑洼或冲击'}` : '无强烈坑洼或冲击') : null,
    ...drivingLines(r.driving),
    r.samples < 30 ? '采样点较少：总览为近似值。' : null,
  ].filter(Boolean);
}

/* Nota de direção econômica, eventos bruscos e corridas medidas: os mesmos nomes do painel web. */
const DRIVE_EVENTS = { 1: '急刹车', 2: '急加速', 3: '急转弯', 4: '冲击' };
/** Impacto (pancada forte seguida de parada): fora dos eventos bruscos e da nota. */
const IMPACT_EVENT = 4;
/** Motivos da nota, na ordem do desconto: [chave do desconto, nome, texto do valor]. */
const DRIVE_MOTIVES = [
  ['p.rpa', '急加速', (s) => `RPA ${fmt(s.rpa, 2)} m/s²`],
  ['p.idle', '停车未熄火', (s) => `${fmt(s.idlePct)}% 的时间`],
  ['p.rpm', '高转速', (s) => `行驶时间的 ${fmt(s.highRpmPct)}%`],
  ['p.events', '剧烈事件', (s) => `${fmt(s.events)}`],
  ['p.kml', '油耗高于平时', (s) => `低于中位数 ${fmt(-s.kmlDiffPct)}%`],
];
function drivingLines(d) {
  if (!d) return [];
  const out = [];
  const s = d.score;
  if (s && s.score != null) {
    out.push(`经济驾驶 ${fmt(s.score)}/100`);
    const motives = DRIVE_MOTIVES.filter(([k]) => (s[k] || 0) >= 0.5)
      .sort((a, b) => s[b[0]] - s[a[0]])
      .map(([k, name, value]) => `${name} (${value(s)}, −${fmt(s[k])})`);
    out.push(motives.length ? `原因：${motives.join(' · ')}` : '原因：无扣分');
  }
  const all = d.events || [];
  all.filter((e) => e.type === IMPACT_EVENT).forEach((e) => {
    out.push(`${fmt(e.g, 1)} g 冲击，车速 ${fmt(e.kmh)} km/h，随后停车（可能发生碰撞）`);
  });
  const events = all.filter((e) => e.type !== IMPACT_EVENT);
  if (events.length) {
    const count = {};
    events.forEach((e) => { count[e.type] = (count[e.type] || 0) + 1; });
    out.push('剧烈事件：' + Object.keys(count).map((t) => `${DRIVE_EVENTS[t] || t} × ${count[t]}`).join(' · '));
  }
  (d.runs || []).forEach((r) => {
    out.push(`${runLabel(r.band)} ${fmt(r.s, 1)} s${r.m != null ? ' · ' + fmt(r.m) + ' m' : ''}`);
  });
  return out;
}

function fillTripSummary(box, r) {
  box.textContent = '';
  tripSummaryLines(r).forEach((t) => { const sp = document.createElement('span'); sp.textContent = t; box.appendChild(sp); });
}

/* ---------------------------------------------------------------- Resumo ao encerrar a viagem */
const TRIP_SUMMARY_KEY = 'app.tripSummaryOnStop';
function tripSummaryAuto() {
  try { return localStorage.getItem(TRIP_SUMMARY_KEY) !== '0'; } catch (e) { return true; }
}
let tripSummaryTimer = null;
/** Chamado quando a captura termina: espera a viagem ser gravada e mostra o resumo dela. */
function scheduleTripSummary(tripId) {
  if (!tripId || !tripSummaryAuto()) return;
  clearTimeout(tripSummaryTimer);
  // O encerramento grava a viagem em até ~3 s (STOP_WAIT_MS no serviço)
  tripSummaryTimer = setTimeout(() => showEndSummary(tripId), 3500);
}
async function showEndSummary(tripId) {
  const r = parse(await nativeAsync((id) => bridge.getTripSummary(id, Number(tripId))).catch(() => null), { ok: false });
  // Conexão de teste, sem sair do lugar: não vale um aviso
  if (!r.ok || (r.km < 0.2 && (r.durationS || 0) < 180)) return;
  if (lastState && lastState.running) return;   // já começou outra captura
  fillTripSummary($('trip-dialog-body'), r);
  markNums($('trip-dialog-body'));
  $('trip-dialog-auto').checked = true;
  const d = $('trip-dialog');
  if (!d.open && typeof d.showModal === 'function') d.showModal();
}
$('trip-dialog-auto').addEventListener('change', (e) => {
  try { localStorage.setItem(TRIP_SUMMARY_KEY, e.target.checked ? '1' : '0'); } catch (err) { /* sem armazenamento */ }
});
$('trip-dialog-close').addEventListener('click', () => $('trip-dialog').close());

// O resumo do fim da viagem fecha sozinho em 15 s; tocar nele para a contagem (a pessoa está lendo).
const TRIP_DIALOG_AUTO_S = 15;
let tripDialogTimer = null;
function tripDialogTick(left) {
  $('trip-dialog-count').textContent = `将在 ${left} 秒后自动关闭`;
  if (left <= 0) { $('trip-dialog').close(); return; }
  tripDialogTimer = setTimeout(() => tripDialogTick(left - 1), 1000);
}
new MutationObserver(() => {
  const d = $('trip-dialog');
  clearTimeout(tripDialogTimer);
  d.classList.remove('parado');
  if (!d.open) return;
  d.style.setProperty('--dialog-ms', TRIP_DIALOG_AUTO_S * 1000 + 'ms');
  tripDialogTick(TRIP_DIALOG_AUTO_S);
}).observe($('trip-dialog'), { attributes: true, attributeFilter: ['open'] });
$('trip-dialog').addEventListener('pointerdown', (e) => {
  const d = $('trip-dialog');
  if (!d.open || d.classList.contains('parado') || e.target.closest('#trip-dialog-close, #trip-dialog-history')) return;
  clearTimeout(tripDialogTimer);
  d.classList.add('parado');
  $('trip-dialog-count').textContent = '倒计时已暂停：阅读完毕后请关闭';
});
$('trip-dialog-history').addEventListener('click', () => {
  $('trip-dialog').close();
  const tab = document.querySelector('.tab[data-tab="history"]');
  if (tab) tab.click();
});
