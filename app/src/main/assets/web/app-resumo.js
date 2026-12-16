'use strict';
/* Resumo: tanque atual, gasolina × etanol, uso do carro e consumo de cada tanque (cálculo em ConsumptionReport.kt;
   o painel web mostra o mesmo, com os mesmos nomes). Os arquivos app-*.js compartilham o escopo global e são
   carregados em ordem (index.html). */
const RS_FUEL = { gasoline: '汽油', ethanol: '乙醇燃料' };
let rsSeq = 0;
let rsData = null;

function rsDay(ms) { return new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }); }
function rsHours(s) {
  const m = Math.round((s || 0) / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}
function rsText(id, text, missing) {
  const el = $(id);
  setNum(el, text != null ? text : (missing || '--'));
  el.classList.toggle('missing', text == null && !!missing);
}

async function loadSummary() {
  const seq = ++rsSeq;
  const odo = currentOdometerKm();
  const json = await nativeAsync((id) => bridge.getConsumptionReport(id, odo != null ? odo : -1)).catch(() => null);
  if (seq !== rsSeq) return;
  const r = parse(json, null);
  rsData = r;
  if (!r) { rsText('rs-cur-since', '总览不可用。'); return; }

  // Uso
  rsText('rs-week-km', `${fmt(r.week.km)} km`);
  $('rs-week-sub').textContent = `${r.week.trips} ${r.week.trips === 1 ? '次行程' : '次行程'}`;
  rsText('rs-month-km', `${fmt(r.month.km)} km`);
  $('rs-month-sub').textContent = r.month.spent > 0 ? `加油支出 ${brl(r.month.spent)}` : '无加油记录';
  rsText('rs-day-km', r.kmPerDay30 != null ? `${fmt(r.kmPerDay30)} km` : null);
  const usage = $('rs-usage');
  usage.replaceChildren();
  [['最近 7 天', r.week], ['本月', r.month], ['全部', r.total]].forEach(([label, u]) => {
    const el = document.createElement('div');
    el.className = 'item';
    const b = document.createElement('b');
    b.className = 'no-num'; // rótulo ("Últimos 7 dias"), não valor
    b.textContent = label;
    const kv = document.createElement('div');
    kv.className = 'kv';
    [
      `${fmt(u.km, 0)} km`,
      `${u.trips} ${u.trips === 1 ? '次行程' : '次行程'}`,
      `行驶 ${rsHours(u.drivingS)}`,
      `${fmt(u.litersEst, 1)} L（估算）`,
      u.km > 0 && u.litersEst > 0.5 ? `${fmt(u.km / u.litersEst, 1)} km/l` : null,
      u.spent > 0 ? `加油支出 ${brl(u.spent)}` : null,
    ].filter(Boolean).forEach((t) => { const sp = document.createElement('span'); sp.textContent = t; kv.appendChild(sp); });
    el.append(b, kv);
    usage.appendChild(el);
  });

  // Tanque atual
  const c = r.current;
  const pill = $('rs-cur-fuel');
  if (!c) {
    pill.textContent = '';
    pill.className = 'pill';
    $('rs-cur-since').textContent = '请在“加油”标签页记录一次加油，以便跟踪油箱。';
    ['rs-cur-km', 'rs-cur-kml', 'rs-cur-cost', 'rs-cur-full'].forEach((id) => rsText(id, null));
    ['rs-cur-km-sub', 'rs-cur-l', 'rs-cur-price', 'rs-cur-full-sub', 'rs-cur-compare'].forEach((id) => { $(id).textContent = ''; });
  } else {
    pill.textContent = RS_FUEL[c.fuel];
    pill.className = 'pill ' + (c.fuel === 'ethanol' ? 'pill-warn' : 'pill-ok');
    $('rs-cur-since').textContent = `自 ${new Date(c.since).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} 加油以来（${FUEL_NAMES[c.fuelType] || c.fuelType}）。`;
    rsText('rs-cur-km', `${fmt(c.km, 0)} km`);
    $('rs-cur-km-sub').textContent = c.kmSource === 'odometer' ? '按里程表' : '按已录制行程';
    rsText('rs-cur-kml', c.kmPerL != null ? `${fmt(c.kmPerL, 1)} km/l` : null, '里程尚少');
    $('rs-cur-l').textContent = `${fmt(c.litersEst, 1)} L（估算）`;
    rsText('rs-cur-cost', c.costEst != null ? brl(c.costEst) : null, '无价格');
    $('rs-cur-price').textContent = c.pricePerL != null ? `${brl(c.pricePerL)}/L` : '';
    rsText('rs-cur-full', c.fullTankKm != null ? `${fmt(c.fullTankKm, 0)} km` : null, '里程尚少');
    $('rs-cur-full-sub').textContent = c.fullTankKm != null ? `按此平均油耗 ${fmt(r.capacityL, 0)} L` : '';
    const other = c.fuel === 'ethanol' ? '汽油' : '乙醇燃料';
    $('rs-cur-compare').textContent = c.ratioToOther != null
      ? `达到${other}的 ${fmt(c.ratioToOther * 100, 0)}%（已闭合油箱 ${fmt(c.otherKmPerL, 1)} km/l）。`
      : c.otherKmPerL != null ? `${other}在已闭合油箱中为 ${fmt(c.otherKmPerL, 1)} km/l；行驶 ${fmt(50)} km 后显示对比。`
        : '';
  }

  // Gasolina × etanol
  const side = (k, s) => {
    rsText(`rs-${k}-kml`, s.kmPerL != null ? `${fmt(s.kmPerL, 1)} km/l` : null, '无已测量油箱');
    $(`rs-${k}-sub`).textContent = s.kmPerL == null ? ''
      : [s.estimated ? '估算（当前油箱）' : `${s.tanks} ${s.tanks === 1 ? '个油箱' : '个油箱'}`,
        s.costPerKm != null ? `${brl(s.costPerKm)}/km` : null].filter(Boolean).join(' · ');
  };
  side('g', r.gasoline);
  side('e', r.ethanol);
  const v = [];
  if (r.ratio != null) {
    v.push(`此车乙醇燃料的续航为汽油的 ${fmt(r.ratio * 100, 0)}%${r.ratioEstimated ? '（估算，尚需完成一个油箱）' : ''}。`);
    if (r.ethanolMaxPrice != null) v.push(`汽油价格为 ${brl(r.gasoline.lastPricePerL)} 时，乙醇燃料在 ${brl(r.ethanolMaxPrice)}/L 以内更划算。`);
    if (r.cheaper) v.push(`按最近支付价格，${r.cheaper === 'ethanol' ? '乙醇燃料' : '汽油'}每公里便宜 ${fmt(r.savingPct * 100, 0)}%。`);
  } else {
    v.push('要进行比较，还需分别测量两种燃料：各一个油箱（或当前油箱行驶 50 km）。');
  }
  $('rs-verdict').textContent = v.join(' ');
  if (!$('rs-price-g').value && r.gasoline.lastPricePerL != null) $('rs-price-g').value = r.gasoline.lastPricePerL.toFixed(2);
  if (!$('rs-price-e').value && r.ethanol.lastPricePerL != null) $('rs-price-e').value = r.ethanol.lastPricePerL.toFixed(2);
  rsPriceCheck();

  // Consumo de cada tanque: barras na mesma escala
  const chart = $('rs-chart');
  chart.replaceChildren();
  const pts = r.chart.slice(-12);
  if (!pts.length) {
    const p = document.createElement('p');
    p.className = 'small muted';
    p.textContent = '从两次有里程记录的满箱加油后开始显示。';
    chart.appendChild(p);
  }
  const max = Math.max(1, ...pts.map((p) => p.kmPerL));
  pts.forEach((p) => {
    const row = document.createElement('div');
    row.className = 'rs-bar-row';
    const lab = document.createElement('span');
    lab.className = 'rs-bar-label';
    lab.textContent = `${rsDay(p.from)}–${rsDay(p.to)}`;
    const track = document.createElement('span');
    track.className = 'rs-bar-track';
    const bar = document.createElement('span');
    bar.className = 'rs-bar rs-' + p.fuel;
    bar.style.width = `${Math.round((p.kmPerL / max) * 100)}%`;
    track.appendChild(bar);
    const val = document.createElement('b');
    val.textContent = `${fmt(p.kmPerL, 1)} km/l`;
    row.append(lab, track, val);
    chart.appendChild(row);
  });
}

/** Preços digitados no posto: qual sai mais barato por km com o consumo medido. */
function rsPriceCheck() {
  const r = rsData;
  const out = $('rs-price-result');
  const g = parseFloat($('rs-price-g').value);
  const e = parseFloat($('rs-price-e').value);
  if (!r || r.ratio == null || !(g > 0) || !(e > 0)) {
    out.textContent = r && r.ratio == null ? '' : '请输入加油站的两个价格以进行比较。';
    return;
  }
  const rel = e / g;
  const gKm = g / r.gasoline.kmPerL;
  const eKm = e / r.ethanol.kmPerL;
  const best = eKm < gKm ? '乙醇燃料' : '汽油';
  const diff = 1 - Math.min(gKm, eKm) / Math.max(gKm, eKm);
  out.textContent = `乙醇燃料为汽油价格的 ${fmt(rel * 100, 0)}%：请加${best}（${brl(Math.min(gKm, eKm))}/km，每公里便宜 ${fmt(diff * 100, 0)}%）。乙醇燃料的上限价：${brl(g * r.ratio)}/L。`;
}
$('rs-price-g').addEventListener('input', rsPriceCheck);
$('rs-price-e').addEventListener('input', rsPriceCheck);
