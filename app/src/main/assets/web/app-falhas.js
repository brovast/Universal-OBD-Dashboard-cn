'use strict';
/* Aba Falhas: códigos ativos com descrição e análise com IA. Só leitura: nada aqui apaga falhas na injeção. */
let lastFaultsKey = '';

function faultItem(code, kind) {
  const d = dtcDescribe(code, meta.dtcDescriptions);
  const el = document.createElement('div');
  el.className = 'item';
  const head = document.createElement('div');
  head.className = 'row-between';
  const title = document.createElement('b');
  title.textContent = code;
  const tag = document.createElement('span');
  tag.className = 'pill ' + (kind === 'pending' ? 'pill-warn' : 'pill-bad');
  tag.textContent = { pending: '待处理', permanent: '永久' }[kind] || '已确认';
  head.append(title, tag);
  el.appendChild(head);
  const text = document.createElement('div');
  text.className = 'small';
  text.textContent = d.text || '尚无此故障码的已知描述。';
  el.appendChild(text);
  if (d.source === 'norma' || d.source === 'grupo') {
    const src = document.createElement('div');
    src.className = 'small muted';
    src.textContent = d.source === 'norma' ? 'SAE 标准通用描述。' : '确切含义取决于制造商。';
    el.appendChild(src);
  }
  const actions = document.createElement('div');
  actions.className = 'actions';
  if (aiReady()) {
    const b = document.createElement('button');
    b.className = 'btn btn-small';
    b.textContent = '用 AI 分析';
    b.addEventListener('click', () => explainDtc({ code, kind, description: d.text }));
    actions.appendChild(b);
  } else {
    const hint = document.createElement('span');
    hint.className = 'small muted';
    hint.textContent = '请在 设置 → 数据与备份 中配置 AI 后再分析。';
    actions.appendChild(hint);
  }
  el.appendChild(actions);
  return el;
}

/* O botão só fica ativo quando a leitura pode acontecer de fato. */
const SCAN_WAIT = {
  CONNECTING: '正在连接适配器…', INITIALIZING: '正在初始化适配器…', RECONNECTING: '正在重新连接适配器…',
};
let scanBusy = false;
let lastScanKey = '';
let lastReadinessAt = 0;
function updateScanButton(s, force) {
  let ready;
  let hint;
  if (s && s.running) {
    ready = s.connection === 'STREAMING';
    hint = ready ? '通过当前采集读取。' : (SCAN_WAIT[s.connection] || '正在等待与喷射系统的连接。');
  } else {
    // A tela atualiza várias vezes por segundo; o Bluetooth basta conferir a cada 3 s.
    if (!force && Date.now() - lastReadinessAt < 3000) return;
    lastReadinessAt = Date.now();
    const r = parse(bridge.faultScanReadiness(), { ready: false, reason: '' });
    ready = r.ready;
    hint = r.reason;
  }
  const key = (ready && !scanBusy) + '|' + hint;
  if (key === lastScanKey) return;
  lastScanKey = key;
  $('fault-scan').disabled = !ready || scanBusy;
  $('fault-scan-hint').textContent = hint;
}

function renderFaultsNow(conf, pend, s) {
  updateScanButton(s);
  const mil = $('mil');
  $('fault-mil').textContent = mil.textContent;
  $('fault-mil').className = mil.className;
  const key = conf.join() + '|' + pend.join() + '|' + aiReady() + '|' + s.connection;
  if (key === lastFaultsKey) return;
  lastFaultsKey = key;
  const box = $('fault-now');
  box.replaceChildren();
  if (conf.length + pend.length === 0) {
    box.className = 'list muted small';
    box.textContent = s.connection === 'STREAMING' ? '当前无活动故障。' : '尚未读取到故障。故障会在采集期间显示。';
    return;
  }
  box.className = 'list';
  conf.forEach((c) => box.appendChild(faultItem(c, 'confirmed')));
  pend.forEach((c) => box.appendChild(faultItem(c, 'pending')));
}

document.querySelectorAll('[data-goto]').forEach((a) => a.addEventListener('click', (e) => {
  e.preventDefault();
  const tab = document.querySelector(`.tab[data-tab="${a.dataset.goto}"]`);
  if (tab) tab.click();
}));

/* ---------------------------------------------------------------- Ler falhas agora */
function scanLine(text, muted) {
  const p = document.createElement('p');
  p.className = muted ? 'muted small' : 'small';
  p.textContent = text;
  return p;
}

function renderScan(r) {
  const box = $('fault-scan-result');
  box.hidden = false;
  box.replaceChildren();
  if (!r.ok) { box.appendChild(scanLine(r.error || '读取失败。')); return; }
  const when = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const mil = r.milOn == null ? '发动机故障灯状态未提供' : r.milOn ? '发动机故障灯亮起' : '发动机故障灯未亮';
  const stored = r.storedCount != null ? ` · 喷射系统已存储 ${r.storedCount} 个故障码` : '';
  box.appendChild(scanLine(`${when} 读取（${r.viaCapture ? '通过采集' : '独立连接'}）：${mil}${stored}。`));
  let total = 0;
  [['confirmed', '已确认'], ['pending', '待处理'], ['permanent', '永久']].forEach(([kind, label]) => {
    const list = r[kind];
    if (list == null) { box.appendChild(scanLine(`${label}故障：喷射系统未提供。`, true)); return; }
    list.forEach((c) => box.appendChild(faultItem(c, kind)));
    total += list.length;
  });
  if (!total) box.appendChild(scanLine('未发现故障。'));
  if (r.freezeCode) box.appendChild(scanLine(`喷射系统已保存故障 ${r.freezeCode} 的定格数据。`, true));
}

$('fault-scan').addEventListener('click', async () => {
  const btn = $('fault-scan');
  if (btn.disabled) return;
  scanBusy = true;
  btn.disabled = true;
  btn.textContent = '正在读取…';
  const res = parse(await nativeAsync((id) => bridge.scanFaults(id)).catch((e) => JSON.stringify({ ok: false, error: e.message })), { ok: false });
  scanBusy = false;
  btn.textContent = '立即读取故障';
  lastScanKey = '';
  updateScanButton(lastState, true);
  renderScan(res);
  toast(res.ok ? '故障读取完成。' : res.error, !res.ok);
  if (res.ok) loadHistory();
});

// Sem captura a tela não recebe atualizações: confere ao abrir a aba e quando o app volta à frente.
document.querySelector('.tab[data-tab="faults"]').addEventListener('click', () => { lastScanKey = ''; updateScanButton(lastState, true); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { lastScanKey = ''; updateScanButton(lastState, true); } });
updateScanButton(lastState, true);
