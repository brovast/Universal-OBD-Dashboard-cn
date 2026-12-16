'use strict';
/* Manutenção: cada item com a próxima troca que o mecânico passou (km e, se quiser, data) e o registro de cada vez
   feita. Os itens do manual do veículo só sugerem valores no select. Os arquivos app-*.js compartilham o escopo
   global e são carregados em ordem (index.html). */
const MT_LEVEL = {
  DUE: { text: '已逾期', cls: 'pill-bad' },
  SOON: { text: '即将到期', cls: 'pill-warn' },
  OK: { text: '正常', cls: 'pill-ok' },
  UNKNOWN: { text: '无记录', cls: '' },
};
const MT_OUTRO = '__outro__';
const dateOnly = (ms) => new Date(ms).toLocaleDateString('pt-BR');
const dateInput = (ms) => { const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 10); };
/** "2026-11-11" do campo de data → meio-dia local (evita cair no dia anterior pelo fuso). */
const fromDateInput = (v) => (v ? new Date(v + 'T12:00:00').getTime() : null);
/** Data em que foi feito (hoje ou antes): hoje vira o instante atual, porque o meio-dia de hoje ainda é futuro de manhã. */
const doneDateInput = (v) => { const t = fromDateInput(v); return t == null ? null : (v === dateInput(Date.now()) ? Math.min(t, Date.now()) : t); };
const numOrNull = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const addMonthsMs = (ms, n) => { const d = new Date(ms); d.setMonth(d.getMonth() + n); return d.getTime(); };

let mtSeq = 0;
let mtItems = {};
let mtPresets = [];
let mtEditingId = null;
let mtRecordingId = null;
let mtTotalKm = null;
let docPresets = [];
let docEditingId = null;
let docRenewingId = null;
const isDoc = (it) => it.kind === 'document';

/* ---------------------------------------------------------------- próxima troca: "daqui a" ↔ "no km / na data" */
/**
 * Liga os campos da próxima troca de um formulário (prefixo pfx) à última vez (baseKm/baseDate: ids dos campos).
 * Digitando "daqui a", o "no km"/"na data" é calculado; digitando o valor final, o "daqui a" acompanha.
 */
function mtLinkNext(pfx, baseKmId, baseDateId) {
  const inKm = $(pfx + '-in-km'), nextKm = $(pfx + '-next-km');
  const inMo = $(pfx + '-in-months'), nextDate = $(pfx + '-next-date');
  const baseKm = () => numOrNull($(baseKmId).value);
  const baseDate = () => fromDateInput($(baseDateId).value) || Date.now();
  const fromInKm = () => { const b = baseKm(), d = numOrNull(inKm.value); if (b != null && d != null) nextKm.value = Math.round(b + d); };
  const fromNextKm = () => { const b = baseKm(), n = numOrNull(nextKm.value); inKm.value = b != null && n != null && n > b ? Math.round(n - b) : ''; };
  const fromInMo = () => { const m = numOrNull(inMo.value); nextDate.value = m ? dateInput(addMonthsMs(baseDate(), Math.round(m))) : ''; };
  const fromNextDate = () => {
    const t = fromDateInput(nextDate.value);
    inMo.value = t && t > baseDate() ? Math.max(1, Math.round((t - baseDate()) / (30.44 * 864e5))) : '';
  };
  inKm.addEventListener('input', fromInKm);
  nextKm.addEventListener('input', fromNextKm);
  inMo.addEventListener('input', fromInMo);
  nextDate.addEventListener('input', fromNextDate);
  $(baseKmId).addEventListener('input', () => { if (inKm.value) fromInKm(); else fromNextKm(); });
  $(baseDateId).addEventListener('input', () => { if (inMo.value) fromInMo(); });
  return {
    /** Preenche pela sugestão (intervalos) ou por valores já anotados. */
    set({ km = null, months = null, nextKmV = null, nextAtV = null } = {}) {
      inKm.value = km ? Math.round(km) : ''; nextKm.value = nextKmV ? Math.round(nextKmV) : '';
      inMo.value = months || ''; nextDate.value = nextAtV ? dateInput(nextAtV) : '';
      if (!nextKmV && km) fromInKm(); else if (nextKmV) fromNextKm();
      if (!nextAtV && months) fromInMo(); else if (nextAtV) fromNextDate();
    },
    /** {nextKm, nextAt} para enviar. Data ou km já passados valem: o item fica vencido e o app avisa. */
    read() {
      const at = fromDateInput(nextDate.value);
      return { nextKm: numOrNull(nextKm.value), nextAt: at || null };
    },
  };
}
const mtNext = mtLinkNext('mt', 'mt-last-km', 'mt-last-when');
const mtRecNext = mtLinkNext('mt-rec', 'mt-rec-km', 'mt-rec-when');

/* ---------------------------------------------------------------- lista */
function mtWhenText(s) {
  if (!s || s.level === 'UNKNOWN') return '请记录上次更换和下次更换。';
  const p = [];
  if (s.remainingKm != null) p.push(s.remainingKm <= 0 ? `已超期 ${fmt(-s.remainingKm, 0)} km（应在 ${fmt(s.nextKm, 0)} km 时更换）` : `还剩 ${fmt(s.remainingKm, 0)} km（在 ${fmt(s.nextKm, 0)} km 时更换）`);
  else if (s.nextKm != null) p.push(`在 ${fmt(s.nextKm, 0)} km 时`);
  if (s.remainingDays != null) p.push(s.remainingDays < 0 ? `已超期 ${-s.remainingDays} 天` : `至 ${dateOnly(s.nextAt)}（还剩 ${s.remainingDays} 天）`);
  return p.join(' · ') || '尚未记录下次更换。';
}

/* ---------------------------------------------------------------- óleo do motor (vida pelo uso) */
const WEAR_OIL = 'engine_oil';
let mtOil = { bases: [], viscosities: [], apiGrades: [] };
const oilBaseLabel = (id) => (mtOil.bases.find((b) => b.id === id) || {}).label || '';

/** Preenche um select do óleo mantendo o valor escolhido; a primeira opção é "não sei". */
function oilFill(id, values, blank) {
  const sel = $(id);
  const cur = sel.value;
  sel.textContent = '';
  const add = (v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); };
  add('', blank);
  values.forEach(([v, t]) => add(v, t));
  if ([...sel.options].some((o) => o.value === cur)) sel.value = cur;
}

function oilFillAll() {
  const visc = mtOil.viscosities.map((v) => [v, v]);
  const bases = mtOil.bases.map((b) => [b.id, b.label]);
  const api = mtOil.apiGrades.map((a) => [a, 'API ' + a]);
  for (const id of ['mt-oil-visc', 'mt-rec-oil-visc']) oilFill(id, visc, '不知道');
  for (const id of ['mt-oil-base', 'mt-rec-oil-base']) oilFill(id, bases, '不知道');
  for (const id of ['mt-oil-api', 'mt-rec-oil-api']) oilFill(id, api, '不知道');
  oilFill('mt-oil-spec-visc', visc, '未填写');
  oilFill('mt-oil-spec-api', api, '未填写');
}

/** Rótulo do fator de uso, o mesmo do painel. */
const oilFactorLabel = (f) => (f >= 1.3 ? '严苛工况' : f > 1.05 ? '中等工况' : '正常工况');

/** "5W-30 API SL ou superior" do manual, para os avisos. */
function oilSpecText(it) {
  const p = [];
  if (it.oilViscosity) p.push(it.oilViscosity);
  if (it.oilApiMin) p.push(`API ${it.oilApiMin} 或更高`);
  return p.join(' ');
}

/** Bloco da vida do óleo no item (barra, km de uso e o óleo da última troca). */
function oilBlock(it, lv) {
  const o = it.oil;
  if (!o) return '';
  const used = [o.viscosity, oilBaseLabel(o.base), o.api ? 'API ' + o.api : ''].filter(Boolean).join(' · ');
  const life = o.lifePct != null
    ? html`<div class="oil-life-head"><span>机油寿命</span><b>${fmt(o.lifePct, 0)}%</b></div>
      <progress class="fw-progress oil-life ${lv}" max="100" value="${Math.round(o.lifePct)}"></progress>
      <div class="small">已行驶 ${fmt(o.realKm, 0)} km，其中机油使用 ${fmt(o.usedKm, 0)} km · ${oilFactorLabel(o.factor)} ${fmt(o.factor, 1)}× · 使用 ${fmt(o.intervalKm, 0)} km 后更换</div>`
    : html`<div class="small muted">机油寿命：应用读取到发动机运行的前几次行程后显示。</div>`;
  return html`<div class="oil-life-box">${life}
    ${used ? html`<div class="small">已加注机油：<span class="no-num">${used}</span></div>` : ''}
    ${o.specOk ? '' : html`<div class="small flag-warn">所加注机油不符合手册要求。手册要求 ${oilSpecText(it)}。</div>`}</div>`;
}

function mtOilShow() {
  $('mt-oil').hidden = !$('mt-wear').checked;
  $('mt-oil-placed').hidden = mtEditingId != null;
}
$('mt-wear').addEventListener('change', mtOilShow);

function mtFillSelect() {
  const sel = $('mt-sel');
  const cur = sel.value;
  sel.textContent = '';
  const add = (v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); };
  add('', '选择保养项目…');
  mtPresets.forEach((p, i) => add(String(i), p.name));
  add(MT_OUTRO, '其他…');
  if ([...sel.options].some((o) => o.value === cur)) sel.value = cur;
}

/* ---------------------------------------------------------------- Saúde do carro (pré-diagnóstico) */
const HL_LEVEL = { NO_DATA: ['无数据', 'pill'], LEARNING: ['学习中', 'pill'], OK: ['正常', 'pill pill-ok'], WATCH: ['注意', 'pill pill-warn'], ALERT: ['需检查', 'pill pill-bad'] };
const HL_SUB = {
  central: '控制单元（喷射）', cooling: '冷却系统', electric: '电气系统', intake: '进气系统', idle: '怠速',
  mixture: '混合气', exhaust: '排气系统', sensors: '温度传感器', clutch: '离合器',
};
/** Texto de cada checagem: o valor da última viagem e, fora do normal, o que olhar. */
const HL_CHECK = {
  warmup: (v, f) => (f ? `用了 ${fmt(v, 0)} min 才达到 80 °C：节温器可能卡在常开位置（或当天非常寒冷）。` : `冷启动后 ${fmt(v, 0)} min 达到 80 °C。`),
  road_cool: (v, f) => (f ? '热机行驶时冷却液温度降到 75 °C 以下：节温器可能卡在常开位置。' : '行驶时温度保持稳定。'),
  overheat: (v, f) => (f ? `达到 ${fmt(v, 0)} °C，并有一段时间超过风扇第 2 挡温度：请检查冷却液液位、风扇和节温器。` : `最高 ${fmt(v, 0)} °C。`),
  charging: (v, f) => (f ? `${fmt(v, 2)} V（1.500 rpm 以上）：${v < 13.5 ? '发电机可能充电不良' : '高于正常值，请检查发电机调节器'}（正常为 13,5 至 14,7 V）。` : `${fmt(v, 2)} V（1.500 rpm 以上）。`),
  rest_v: (v, f) => (f ? `${fmt(v, 2)} V（静止、启动前）：蓄电池电量耗尽或不足。` : `${fmt(v, 2)} V 静止${hlSoc(v)}。`),
  crank_v: (v, f) => (f ? `启动时降至 ${fmt(v, 2)} V，低于本车正常值或 9,6 V：蓄电池性能下降或起动机负载过大。` : `启动时 ${fmt(v, 2)} V。`),
  crank_s: (v, f) => (f ? `启动时拖动 ${fmt(v, 1)} s（累计各次尝试），超过正常值：可能是蓄电池、起动机、燃油泵或点火系统。` : `着车用时 ${fmt(v, 1)} s。`),
  idle_vacuum: (v, f) => (f ? `怠速时 MAP 为大气压力的 ${fmt(v * 100, 0)}%，高于本车正常值：真空度偏弱。建议检查漏气、软管、碳罐和气缸压缩。` : `怠速时 MAP 为大气压力的 ${fmt(v * 100, 0)}%。`),
  map_offset: (v, f) => (f ? `发动机关闭时，MAP 传感器读数比大气压力${v > 0 ? '高' : '低'} ${fmt(Math.abs(v), 1)} kPa：传感器失准或软管堵塞。` : `发动机关闭时，MAP 传感器与大气压力相差 ${fmt(v, 1)} kPa。`),
  idle_rpm: (v, f) => (f ? `热机怠速时转速波动 ±${fmt(v, 0)} rpm：节气门体脏污、漏气或火花塞/高压线问题。` : `怠速转速稳定（±${fmt(v, 0)} rpm）。`),
  idle_level: (v, f) => (f ? `热机怠速 ${fmt(v, 0)} rpm，明显偏离发动机手册要求或本车正常值：节气门体脏污、油门踏板或漏气。` : `热机怠速 ${fmt(v, 0)} rpm。`),
  stft_idle: (v, f) => (f
    ? `怠速时喷射系统${v > 0 ? '增加' : '减少'}了 ${fmt(Math.abs(v), 1)}% 燃油，超出正常范围。若仅在怠速时出现，最常见的是漏气（软管、进气歧管垫、碳罐电磁阀）。`
    : `怠速混合气修正为 ${fmt(v, 1)}%。`),
  stft_cruise: (v, f) => (f
    ? `行驶时喷射系统${v > 0 ? '增加' : '减少'}了 ${fmt(Math.abs(v), 1)}% 燃油，超出正常范围。若怠速时也出现，则指向燃油或喷射系统（燃油泵、滤清器、喷油嘴、压力）或某个传感器。`
    : `行驶混合气修正为 ${fmt(v, 1)}%。`),
  o2_post: (v, f) => (f
    ? `热机时催化器后氧传感器电压为 ${fmt(v, 2)} V，偏低：通常是排气在到达该传感器前漏入空气（垫片或破孔），或传感器本身故障。`
    : `催化器后氧传感器 ${fmt(v, 2)} V（催化器正常工作）。`),
  temp_plaus: (v, f) => (f
    ? `冷启动后，进气温度比冷却液温度${v > 0 ? '高' : '低'} ${fmt(Math.abs(v), 0)} °C；车辆已停放数小时，两者本应接近。可能某个传感器不准（或车辆停在阳光下）。`
    : `冷启动时温度传感器读数一致（相差 ${fmt(Math.abs(v), 0)} °C）。`),
  clutch_slip: (v, f) => (f
    ? `带负荷时转速比挡位对应转速高 ${fmt(v, 1)}%：离合器可能打滑（摩擦片磨损、压盘或拉索调整问题）。`
    : `带负荷时离合器抓得住（相差 ${fmt(v, 1)}%）。`),
};
const HL_EMPTY = {
  warmup: '尚无冷启动记录。', road_cool: '尚无热机行驶路段记录。', overheat: '尚无热机运行记录。',
  charging: '尚无 1.500 rpm 以上运行记录。', rest_v: '静止电压：需要在 ESP32 上安装蓄电池分压电路。', crank_v: '启动压降：需要蓄电池分压电路和 ESP32 固件 1.7。',
  crank_s: '启动时间：需要蓄电池分压电路和 ESP32 固件 2.4。',
  idle_level: '尚无热机怠速记录。',
  idle_vacuum: '尚无热机怠速记录（静止、未开空调）。', map_offset: '尚无点火开关打开、发动机关闭时的读数。', idle_rpm: '尚无热机怠速记录。',
  stft_idle: '尚无热机怠速记录。', stft_cruise: '尚无热机轻负荷行驶路段记录。',
  o2_post: '尚无发动机热机 5 min 的记录（或配置档案不读取催化器后氧传感器）。',
  temp_plaus: '尚无车辆停放数小时后的冷启动记录。',
  clutch_slip: '尚无某挡位下的强力加速记录（或配置档案没有各挡位传动比）。',
};
// Na mistura, a atenção vem da mediana das últimas viagens (não de uma viagem só): o texto segue o estado da checagem.
const HL_ROLLING = new Set(['stft_idle', 'stft_cruise']);
const hlFlagged = (c) => c.lastFlagged || (HL_ROLLING.has(c.id) && c.level === 'WATCH');
/** Valor de cada checagem com CUSUM (mudança pequena e constante): [unidade, casas, multiplicador], como o painel. */
const HL_DRIFT_UNIT = { rest_v: [' V', 2, 1], crank_v: [' V', 2, 1], crank_s: [' s', 1, 1], charging: [' V', 2, 1], idle_vacuum: ['%', 0, 100], idle_level: [' rpm', 0, 1] };
function hlDriftText(id, d) {
  const [unit, digits, mult] = HL_DRIFT_UNIT[id] || ['', 2, 1];
  return ` 缓慢变化：本车正常值原为 ${fmt(d.from * mult, digits)}${unit}，最近几次行程为 ${fmt(d.to * mult, digits)}${unit}。`;
}
/** Carga estimada pela tensão em repouso (tabela BCI; vale com a bateria parada há horas). */
function hlSoc(v) {
  const t = [[11.89, 0], [12.06, 25], [12.24, 50], [12.45, 75], [12.65, 100]];
  if (v == null || v < 10 || v > 13.5) return '';
  let p = 100;
  if (v <= t[0][0]) p = 0;
  else if (v < t[4][0]) {
    const i = t.findIndex((x) => x[0] >= v);
    p = t[i - 1][1] + (v - t[i - 1][0]) / (t[i][0] - t[i - 1][0]) * (t[i][1] - t[i - 1][1]);
  }
  return `（电量约 ${fmt(p, 0)}%，前提是蓄电池已静置数小时）`;
}
let hlData = null;

/** Bateria do ESP32 fora da rede do carro na última viagem: o repouso e a partida dela foram descartados. */
function hlEspBattLine(e) {
  if (!e || !e.off) return null;
  return `上次行程中，ESP32 读取的蓄电池电压比车辆电网${e.diff < 0 ? '低' : '高'} ${fmt(Math.abs(e.diff), 1)} V：静止和启动数据已丢弃。这不是车辆故障；请检查板卡供电（保险丝、接头和接地）。`;
}

function hlCentralLines(c) {
  if (!c) return ['尚无控制单元读数。'];
  const out = [];
  if (c.mil) out.push('发动机故障灯亮起。');
  if (c.confirmed.length) out.push('已确认故障码：' + c.confirmed.join(', ') + '（请查看“故障”标签页）。');
  if (c.pending.length) out.push('待处理故障码：' + c.pending.join(', ') + '。');
  if (!out.length) out.push('发动机故障灯未亮，无故障码。');
  if (c.incomplete && c.incomplete.length) out.push('控制单元自检尚未完成：' + c.incomplete.join(', ') + '（断开蓄电池或清除故障码后属正常现象）。');
  return out;
}

function renderHealth() {
  hlData = parse(bridge.getHealth(), null);
  const list = $('hl-list');
  list.textContent = '';
  if (!hlData) return;
  const order = ['NO_DATA', 'LEARNING', 'OK', 'WATCH', 'ALERT'];
  const worst = hlData.subsystems.reduce((w, s) => (order.indexOf(s.level) > order.indexOf(w) ? s.level : w), 'NO_DATA');
  $('hl-pill').textContent = HL_LEVEL[worst][0];
  $('hl-pill').className = HL_LEVEL[worst][1];
  for (const sub of hlData.subsystems) {
    const box = document.createElement('div');
    box.className = 'health-sub';
    const head = document.createElement('div');
    head.className = 'esp-head';
    const name = document.createElement('b');
    name.textContent = HL_SUB[sub.id] || sub.id;
    const pill = document.createElement('span');
    pill.className = HL_LEVEL[sub.level][1];
    pill.textContent = HL_LEVEL[sub.level][0];
    const side = document.createElement('span');
    side.className = 'hl-side';
    // Zerar só esta parte, antes do selo e com o mesmo desenho dele (a Central vem da própria central: não tem o que zerar)
    if (sub.id !== 'central' && sub.level !== 'NO_DATA') {
      const z = document.createElement('button');
      z.className = 'pill hl-zero';
      z.dataset.hlZero = sub.id;
      z.textContent = '清零';
      z.setAttribute('aria-label', `清零 ${HL_SUB[sub.id] || sub.id}`);
      side.append(z);
    }
    side.append(pill);
    head.append(name, side);
    const ul = document.createElement('ul');
    const lines = sub.id === 'central'
      ? hlCentralLines(hlData.central).map((t) => [t, sub.level !== 'OK'])
      : sub.checks.map((c) => {
        if (c.value == null) return [HL_EMPTY[c.id] || '无数据。', false];
        const txt = HL_CHECK[c.id] ? HL_CHECK[c.id](c.value, hlFlagged(c)) : String(c.value);
        const rep = c.flagged ? ` 最近 ${c.recent} 次行程中有 ${c.flagged} 次异常。`
          : c.drift ? hlDriftText(c.id, c.drift)
            : c.level === 'LEARNING' ? ' 正在学习本车正常值（5 次行程）。' : '';
        return [txt + rep, c.level === 'WATCH' || c.level === 'ALERT'];
      });
    const espLine = sub.id === 'electric' ? hlEspBattLine(hlData.espBatt) : null;
    if (espLine) lines.push([espLine, true]);
    for (const [t, flag] of lines) {
      const li = document.createElement('li');
      li.textContent = t;
      if (flag) li.className = 'flag';
      ul.appendChild(li);
    }
    box.append(head, ul);
    list.appendChild(box);
  }
}

$('hl-share').addEventListener('click', () => {
  if (!hlData) return;
  const lines = ['车辆健康（应用预诊断；仅建议检查，并非诊断结论）', ''];
  for (const sub of hlData.subsystems) {
    lines.push(`${HL_SUB[sub.id] || sub.id}: ${HL_LEVEL[sub.level][0]}`);
    if (sub.id === 'central') hlCentralLines(hlData.central).forEach((t) => lines.push('- ' + t));
    else sub.checks.filter((c) => c.value != null).forEach((c) => lines.push('- ' + HL_CHECK[c.id](c.value, hlFlagged(c))));
    if (sub.id === 'electric' && hlEspBattLine(hlData.espBatt)) lines.push('- ' + hlEspBattLine(hlData.espBatt));
  }
  bridge.shareHealth(lines.join('\n'));
});
$('hl-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-hl-zero]');
  if (!b) return;
  const nome = HL_SUB[b.dataset.hlZero] || b.dataset.hlZero;
  if (!confirm(`清零${nome}？仅清除该部分的历史记录，它将重新开始观察；其他部分不受影响。请在车辆静止时操作：进行中的行程会重新计入。`)) return;
  okOrToast(bridge.clearHealthPart(b.dataset.hlZero), `${nome}：已清零。`);
  renderHealth();
});
$('hl-reset').addEventListener('click', () => {
  if (!confirm('重新开始全部预诊断？所有部分的历史记录都会被清除，应用将从头观察（适合大修之后）。若只需重置某一部分，请使用该部分的“清零”。')) return;
  okOrToast(bridge.clearHealth(), '预诊断已重新开始。');
  renderHealth();
});

async function loadMaintenance() {
  renderHealth();
  const seq = ++mtSeq;
  const json = await nativeAsync((id) => bridge.getMaintenance(id)).catch((e) => { toast(e.message, true); return null; });
  if (seq !== mtSeq) return;
  const data = parse(json, { items: [], presets: [] });
  mtTotalKm = Number.isFinite(data.totalKm) ? data.totalKm : null;
  mtPresets = data.presets || [];
  if (data.oilOptions) mtOil = data.oilOptions;
  oilFillAll();
  mtFillSelect();
  if (mtEditingId == null && !$('mt-last-km').value && mtTotalKm != null) $('mt-last-km').value = Math.round(mtTotalKm);
  if (mtEditingId == null && !$('mt-last-when').value) $('mt-last-when').value = dateInput(Date.now());
  $('mt-km').textContent = mtTotalKm != null ? fmt(mtTotalKm, 0) : '--';
  $('mt-due').textContent = data.items.filter((i) => i.status.level === 'DUE').length;
  $('mt-soon').textContent = data.items.filter((i) => i.status.level === 'SOON').length;
  docPresets = data.docPresets || [];
  docFillSelect();
  mtItems = {};
  const services = data.items.filter((i) => !isDoc(i));
  const lb = $('mt-list');
  lb.innerHTML = html`${services.length ? '' : emptyState('maint', '尚无保养项目', '请在表单中选择项目并记录下次更换：应用会根据里程表或日期提醒您。')}`;
  renderDocs(data.items.filter(isDoc));
  services.forEach((it) => {
    mtItems[it.id] = it;
    const lv = MT_LEVEL[it.status.level] || MT_LEVEL.UNKNOWN;
    const last = it.records[0];
    const el = document.createElement('div');
    el.className = 'item';
    el.innerHTML = html`<b class="no-num">${it.name}</b> <span class="pill ${lv.cls}">${lv.text}</span>
      <div class="small">${mtWhenText(it.status)}</div>
      <div class="kv"><span>${last ? '上次：' + dateOnly(last.timestamp) + (last.odometerKm != null ? ' · ' + fmt(last.odometerKm, 0) + ' km' : '') : '从未记录'}</span></div>
      ${oilBlock(it, lv.cls)}
      ${it.notes ? html`<div class="small muted no-num">${it.notes}</div>` : ''}
      ${it.records.length ? html`<details class="small"><summary>历史记录（${it.records.length}）</summary>${it.records.map((r) =>
        html`<div class="kv"><span>${dateOnly(r.timestamp)}</span><span>${r.odometerKm != null ? fmt(r.odometerKm, 0) + ' km' : '无 km'}</span>${r.oilViscosity || r.oilBase ? html`<span class="no-num">${[r.oilViscosity, oilBaseLabel(r.oilBase)].filter(Boolean).join(' ')}</span>` : ''}
        <span>${r.cost != null ? 'R$ ' + fmt(r.cost, 2) : ''}</span><span>${r.notes || ''}</span>
        <button class="btn btn-small btn-danger-outline" data-mt-rdel="${r.id}">删除</button></div>`)}</details>` : ''}
      <div class="actions"><button class="btn btn-small btn-primary" data-mt-done="${it.id}">已完成</button>
      <button class="btn btn-small" data-mt-edit="${it.id}">编辑</button>
      <button class="btn btn-small btn-danger-outline" data-mt-del="${it.id}">删除</button></div>`;
    lb.appendChild(el);
  });
}

/* ---------------------------------------------------------------- documentos do carro */
/* Licenciamento, IPVA, seguro, CNH: vencem só pela data. Ficam na mesma lista da manutenção (tipo "document"), então
   o aviso, o backup e o envio ao painel são os mesmos. */
function renderDocs(docs) {
  const box = $('doc-list');
  box.innerHTML = html`${docs.length ? '' : emptyState('file', '尚无证件记录', '请记录 licenciamento（车辆年检）、IPVA（机动车税）、保险和 CNH（驾驶证）的到期日：应用会提前 30 天提醒。')}`;
  docs.forEach((it) => {
    mtItems[it.id] = it;
    const lv = MT_LEVEL[it.status.level] || MT_LEVEL.UNKNOWN;
    const last = it.records[0];
    const el = document.createElement('div');
    el.className = 'item';
    el.innerHTML = html`<b class="no-num">${it.name}</b> <span class="pill ${lv.cls}">${it.status.level === 'UNKNOWN' ? '无到期日' : lv.text}</span>
      <div class="small">${mtWhenText(it.status)}</div>
      <div class="kv"><span>${last ? '续期于 ' + dateOnly(last.timestamp) : '无续期记录'}${it.intervalMonths ? ' · 每 ' + it.intervalMonths + ' 个月续期一次' : ''}</span></div>
      ${it.notes ? html`<div class="small muted no-num">${it.notes}</div>` : ''}
      ${it.records.length ? html`<details class="small"><summary>续期记录（${it.records.length}）</summary>${it.records.map((r) =>
        html`<div class="kv"><span>${dateOnly(r.timestamp)}</span><span>${r.cost != null ? 'R$ ' + fmt(r.cost, 2) : ''}</span><span>${r.notes || ''}</span>
        <button class="btn btn-small btn-danger-outline" data-mt-rdel="${r.id}">删除</button></div>`)}</details>` : ''}
      <div class="actions"><button class="btn btn-small btn-primary" data-doc-renew="${it.id}">已续期</button>
      <button class="btn btn-small" data-doc-edit="${it.id}">编辑</button>
      <button class="btn btn-small btn-danger-outline" data-mt-del="${it.id}">删除</button></div>`;
    box.appendChild(el);
  });
}

function docFillSelect() {
  const sel = $('doc-sel');
  const cur = sel.value;
  sel.textContent = '';
  const add = (v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); };
  add('', '选择证件…');
  docPresets.forEach((p, i) => add(String(i), p.name));
  add(MT_OUTRO, '其他…');
  if ([...sel.options].some((o) => o.value === cur)) sel.value = cur;
}

$('doc-sel').addEventListener('change', () => {
  const v = $('doc-sel').value;
  $('doc-name-wrap').hidden = v !== MT_OUTRO;
  const p = v !== '' && v !== MT_OUTRO ? docPresets[Number(v)] : null;
  if (p) {
    $('doc-months').value = p.intervalMonths || '';
    if (!$('doc-notes').value && p.notes) $('doc-notes').value = p.notes;
  }
});

function docResetForm() {
  docEditingId = null;
  ['doc-name', 'doc-notes', 'doc-next', 'doc-months'].forEach((id) => { $(id).value = ''; });
  $('doc-sel').value = '';
  $('doc-sel').disabled = false;
  $('doc-name-wrap').hidden = true;
  $('doc-form-title').textContent = '新建证件';
  $('doc-cancel').hidden = true;
}

$('doc-save').addEventListener('click', async () => {
  const v = $('doc-sel').value;
  const p = v !== '' && v !== MT_OUTRO ? docPresets[Number(v)] : null;
  const name = docEditingId != null || v === MT_OUTRO ? $('doc-name').value.trim() : (p ? p.name : '');
  if (!name) { toast('请选择证件或输入名称。', true); return; }
  const nextAt = fromDateInput($('doc-next').value);
  if (!nextAt) { toast('请填写到期日期。', true); return; }
  const body = { kind: 'document', id: docEditingId, name, notes: $('doc-notes').value.trim(), nextAt, months: numOrNull($('doc-months').value) };
  const vencido = nextAt < Date.now();
  const ok = (docEditingId == null ? '证件已保存' : '证件已修改') + (vencido ? '。该证件已逾期：会以红色显示，应用将提醒您。' : '');
  if (await mtCall((id) => bridge.saveMaintenanceItem(id, JSON.stringify(body)), ok)) docResetForm();
});
$('doc-cancel').addEventListener('click', docResetForm);

function docOpenRenew(it) {
  docRenewingId = it.id;
  $('doc-rec-name').textContent = it.name;
  $('doc-rec-when').value = dateInput(Date.now());
  // Novo vencimento sugerido: o antigo (ou hoje, se já venceu há muito) mais o "renova a cada"
  const base = it.status.nextAt || Date.now();
  $('doc-rec-next').value = it.intervalMonths ? dateInput(addMonthsMs(base, it.intervalMonths)) : '';
  $('doc-rec-cost').value = '';
  $('doc-rec-notes').value = '';
  $('doc-rec-form').hidden = false;
  $('doc-rec-form').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
$('doc-rec-cancel').addEventListener('click', () => { $('doc-rec-form').hidden = true; docRenewingId = null; });
$('doc-rec-save').addEventListener('click', async () => {
  if (docRenewingId == null) return;
  const nextAt = fromDateInput($('doc-rec-next').value);
  if (!nextAt) { toast('请填写新的到期日。', true); return; }
  const body = { itemId: docRenewingId, timestamp: doneDateInput($('doc-rec-when').value), nextAt, cost: numOrNull($('doc-rec-cost').value), notes: $('doc-rec-notes').value.trim() };
  if (await mtCall((id) => bridge.addMaintenanceRecord(id, JSON.stringify(body)), '续期已记录')) {
    $('doc-rec-form').hidden = true;
    docRenewingId = null;
  }
});

/* ---------------------------------------------------------------- novo item / edição */
$('mt-sel').addEventListener('change', () => {
  const v = $('mt-sel').value;
  $('mt-name-wrap').hidden = v !== MT_OUTRO;
  const p = v !== '' && v !== MT_OUTRO ? mtPresets[Number(v)] : null;
  if (p) {
    // Sugestão do manual: o mecânico pode passar outro número, é só trocar
    mtNext.set({ km: p.intervalKm, months: p.intervalMonths });
    if (!$('mt-notes').value && p.notes) $('mt-notes').value = p.notes;
  }
  // O item do óleo do manual já vem com a vida pelo uso e o óleo pedido
  $('mt-wear').checked = !!(p && p.wear === WEAR_OIL);
  $('mt-oil-spec-visc').value = (p && p.oilViscosity && mtOil.viscosities.includes(p.oilViscosity)) ? p.oilViscosity : '';
  $('mt-oil-spec-api').value = (p && p.oilApiMin) || '';
  if (p && p.oilViscosity && !$('mt-oil-visc').value && mtOil.viscosities.includes(p.oilViscosity)) $('mt-oil-visc').value = p.oilViscosity;
  mtOilShow();
});

function mtResetForm() {
  mtEditingId = null;
  ['mt-name', 'mt-notes'].forEach((id) => { $(id).value = ''; });
  $('mt-sel').value = '';
  $('mt-sel').disabled = false;
  $('mt-name-wrap').hidden = true;
  $('mt-last-when').value = dateInput(Date.now());
  $('mt-last-km').value = mtTotalKm != null ? Math.round(mtTotalKm) : '';
  mtNext.set({});
  $('mt-wear').checked = false;
  ['mt-oil-spec-visc', 'mt-oil-spec-api', 'mt-oil-visc', 'mt-oil-base', 'mt-oil-api'].forEach((id) => { $(id).value = ''; });
  $('mt-form-title').textContent = '新建保养项目';
  $('mt-last-wrap').hidden = false;
  $('mt-cancel').hidden = true;
  mtOilShow();
}

async function mtCall(call, okText) {
  const r = parse(await nativeAsync(call).catch((e) => JSON.stringify({ ok: false, error: e.message })), { ok: false, error: '错误' });
  if (!r.ok) { toast(r.error || '无法保存', true); return null; }
  if (okText) toast(okText);
  loadMaintenance();
  return r;
}

function mtItemName() {
  if (mtEditingId != null || $('mt-sel').value === MT_OUTRO) return $('mt-name').value.trim();
  const p = mtPresets[Number($('mt-sel').value)];
  return $('mt-sel').value !== '' && p ? p.name : '';
}

$('mt-save').addEventListener('click', async () => {
  const name = mtItemName();
  if (!name) { toast('请选择项目或输入名称。', true); return; }
  if (mtEditingId == null && numOrNull($('mt-last-km').value) == null) { toast('请填写上次更换时的里程（若不记得，可填当前里程表读数）。', true); return; }
  const body = { id: mtEditingId, name, notes: $('mt-notes').value.trim(), ...mtNext.read() };
  if ($('mt-wear').checked) {
    body.wear = WEAR_OIL;
    body.itemOilViscosity = $('mt-oil-spec-visc').value || null;
    body.itemOilApiMin = $('mt-oil-spec-api').value || null;
  }
  if (mtEditingId == null) {
    body.lastAt = doneDateInput($('mt-last-when').value);
    body.lastKm = numOrNull($('mt-last-km').value);
    if (body.wear) Object.assign(body, { oilViscosity: $('mt-oil-visc').value || null, oilBase: $('mt-oil-base').value || null, oilApi: $('mt-oil-api').value || null });
  }
  // Próxima troca já passada (pela data ou pelo km de hoje): cadastra assim mesmo e avisa que já está vencido
  const vencido = (body.nextAt && body.nextAt < Date.now()) || (body.nextKm != null && mtTotalKm != null && body.nextKm <= mtTotalKm);
  const ok = (mtEditingId == null ? '项目已创建' : '项目已修改') + (vencido ? '。该项目已逾期：会以红色显示，应用将提醒您。' : '');
  if (await mtCall((id) => bridge.saveMaintenanceItem(id, JSON.stringify(body)), ok)) mtResetForm();
});
$('mt-cancel').addEventListener('click', mtResetForm);

/* ---------------------------------------------------------------- feito (registro) */
function mtOpenRecord(it) {
  mtRecordingId = it.id;
  $('mt-rec-name').textContent = it.name;
  $('mt-rec-when').value = dateInput(Date.now());
  $('mt-rec-km').value = mtTotalKm != null ? Math.round(mtTotalKm) : '';
  $('mt-rec-cost').value = '';
  $('mt-rec-notes').value = '';
  // Sugere o mesmo intervalo da vez anterior; o mecânico pode passar outro
  mtRecNext.set({ km: it.intervalKm, months: it.intervalMonths });
  // Troca de óleo: o óleo colocado, sugerindo o da vez anterior
  const oil = it.wear === WEAR_OIL;
  $('mt-rec-oil').hidden = !oil;
  if (oil) {
    const prev = it.records[0] || {};
    $('mt-rec-oil-visc').value = prev.oilViscosity || (mtOil.viscosities.includes(it.oilViscosity) ? it.oilViscosity : '');
    $('mt-rec-oil-base').value = prev.oilBase || '';
    $('mt-rec-oil-api').value = prev.oilApi || '';
    $('mt-rec-oil-hint').textContent = oilSpecText(it) ? `手册要求 ${oilSpecText(it)}。` : '';
  }
  $('mt-rec-form').hidden = false;
  $('mt-rec-form').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
$('mt-rec-cancel').addEventListener('click', () => { $('mt-rec-form').hidden = true; mtRecordingId = null; });
$('mt-rec-save').addEventListener('click', async () => {
  if (mtRecordingId == null) return;
  if (numOrNull($('mt-rec-km').value) == null) { toast('请填写里程表读数（km）。', true); return; }
  const body = {
    itemId: mtRecordingId, timestamp: doneDateInput($('mt-rec-when').value), odometerKm: numOrNull($('mt-rec-km').value),
    cost: numOrNull($('mt-rec-cost').value), notes: $('mt-rec-notes').value.trim(), ...mtRecNext.read(),
  };
  if (!$('mt-rec-oil').hidden) {
    Object.assign(body, { oilViscosity: $('mt-rec-oil-visc').value || null, oilBase: $('mt-rec-oil-base').value || null, oilApi: $('mt-rec-oil-api').value || null });
  }
  if (await mtCall((id) => bridge.addMaintenanceRecord(id, JSON.stringify(body)), '保养已记录')) {
    $('mt-rec-form').hidden = true;
    mtRecordingId = null;
  }
});

/* ---------------------------------------------------------------- ações das listas (itens e documentos) */
function mtListClick(e) {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.docRenew) docOpenRenew(mtItems[b.dataset.docRenew]);
  if (b.dataset.docEdit) {
    const it = mtItems[b.dataset.docEdit];
    docEditingId = it.id;
    $('doc-sel').value = MT_OUTRO;
    $('doc-sel').disabled = true;
    $('doc-name-wrap').hidden = false;
    $('doc-name').value = it.name;
    $('doc-notes').value = it.notes || '';
    $('doc-next').value = it.status.nextAt ? dateInput(it.status.nextAt) : '';
    $('doc-months').value = it.intervalMonths || '';
    $('doc-form-title').textContent = '编辑证件';
    $('doc-cancel').hidden = false;
    $('doc-name').focus();
  }
  if (b.dataset.mtDone) mtOpenRecord(mtItems[b.dataset.mtDone]);
  if (b.dataset.mtEdit) {
    const it = mtItems[b.dataset.mtEdit];
    mtEditingId = it.id;
    $('mt-sel').value = MT_OUTRO;
    $('mt-sel').disabled = true;
    $('mt-name-wrap').hidden = false;
    $('mt-name').value = it.name;
    $('mt-notes').value = it.notes || '';
    // a base do "daqui a" é a última vez registrada
    const last = it.records[0];
    $('mt-last-when').value = last ? dateInput(last.timestamp) : dateInput(Date.now());
    $('mt-last-km').value = last && last.odometerKm != null ? Math.round(last.odometerKm) : (mtTotalKm != null ? Math.round(mtTotalKm) : '');
    mtNext.set({ nextKmV: it.status.nextKm, nextAtV: it.setNextAt || (it.intervalMonths ? it.status.nextAt : null) });
    $('mt-form-title').textContent = '编辑项目';
    $('mt-last-wrap').hidden = true;
    $('mt-cancel').hidden = false;
    $('mt-wear').checked = it.wear === WEAR_OIL;
    $('mt-oil-spec-visc').value = mtOil.viscosities.includes(it.oilViscosity) ? it.oilViscosity : '';
    $('mt-oil-spec-api').value = it.oilApiMin || '';
    mtOilShow();
    $('mt-name').focus();
  }
  if (b.dataset.mtDel && confirm(`删除“${mtItems[b.dataset.mtDel].name}”及其历史记录？`)) {
    mtCall((id) => bridge.deleteMaintenanceItem(id, Number(b.dataset.mtDel)), '项目已删除');
  }
  if (b.dataset.mtRdel && confirm('删除这条记录？')) {
    mtCall((id) => bridge.deleteMaintenanceRecord(id, Number(b.dataset.mtRdel)), '记录已删除');
  }
}
$('mt-list').addEventListener('click', mtListClick);
$('doc-list').addEventListener('click', mtListClick);

mtResetForm();
docResetForm();

/* ---------------------------------------------------------------- aviso de manutenção no alto do app */
/* Ao abrir o app (no máximo a cada 12 h) e durante a captura, quando o km lido faz um item vencer: uma faixa no
   alto com o item, "Ver na Manutenção" e o ✕. Fecha sozinha em 10 s. A notificação diária do Android continua. */
const MT_AVISO_KEY = 'manutencao.avisoEm';
const MT_AVISO_INTERVALO_MS = 12 * 3600e3;
const MT_AVISO_DURA_MS = 10000;
const mtAvisados = new Set();
let mtAvisoTimer = 0;

function mtEsconderAviso() {
  clearTimeout(mtAvisoTimer);
  $('mt-aviso').hidden = true;
}

function mtMostrarAviso(itens, vencidos) {
  const primeiro = itens[0];
  $('mt-aviso').classList.toggle('due', vencidos);
  const doc = isDoc(primeiro);
  $('mt-aviso-titulo').textContent = vencidos ? (doc ? '证件已逾期' : '保养已逾期') : (doc ? '证件即将到期' : '保养即将到期');
  $('mt-aviso-texto').textContent = `${primeiro.name}: ${mtWhenText(primeiro.status)}` + (itens.length > 1 ? `（另有 ${itens.length - 1} 项）` : '');
  // Recomeça a barra de tempo
  const barra = $('mt-aviso-barra');
  barra.classList.remove('correndo');
  void barra.offsetWidth;
  barra.classList.add('correndo');
  $('mt-aviso').hidden = false;
  clearTimeout(mtAvisoTimer);
  mtAvisoTimer = setTimeout(mtEsconderAviso, MT_AVISO_DURA_MS);
}

async function mtConferirAvisos(origem) {
  const data = parse(await nativeAsync((id) => bridge.getMaintenance(id)).catch(() => null), null);
  if (!data || !Array.isArray(data.items)) return;
  const due = data.items.filter((i) => i.status.level === 'DUE');
  if (origem === 'abrir') {
    const soon = data.items.filter((i) => i.status.level === 'SOON');
    due.forEach((i) => mtAvisados.add(i.id));
    if (!due.length && !soon.length) return;
    let ultimo = 0;
    try { ultimo = Number(localStorage.getItem(MT_AVISO_KEY)) || 0; } catch (e) { /* sem armazenamento: avisa */ }
    if (Date.now() - ultimo < MT_AVISO_INTERVALO_MS) return;
    try { localStorage.setItem(MT_AVISO_KEY, String(Date.now())); } catch (e) { /* idem */ }
    mtMostrarAviso(due.length ? due : soon, due.length > 0);
    return;
  }
  // Durante a captura: só o que acabou de vencer com o km lido agora
  const novos = due.filter((i) => !mtAvisados.has(i.id));
  novos.forEach((i) => mtAvisados.add(i.id));
  if (novos.length) mtMostrarAviso(novos, true);
}

$('mt-aviso-fechar').addEventListener('click', mtEsconderAviso);
$('mt-aviso-ver').addEventListener('click', () => {
  mtEsconderAviso();
  const aba = document.querySelector('.tab[data-tab="maint"]');
  if (aba) aba.click();
});
setInterval(() => { if (lastState && lastState.running) mtConferirAvisos('captura').catch(() => {}); }, 90000);
