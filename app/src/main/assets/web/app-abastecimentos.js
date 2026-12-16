'use strict';
/* Abastecimentos: registro, consumo real, calibração e CSV. Os arquivos app-*.js compartilham o escopo global e são carregados em ordem (index.html). */
/* ---------------------------------------------------------------- Abastecimentos */
const FUEL_NAMES = { gasoline: '汽油', gasoline_premium: '含添加剂汽油', ethanol: '乙醇燃料', mix: '混合燃料' };
const brl = (v, d = 2) => (v == null ? '--' : 'R$ ' + fmt(v, d));
const localInput = (ms) => { const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };

let fuelSeq = 0;
let fuItems = {};
/** Abastecimento em edição no formulário de cima (null = novo registro). */
let fuEditingId = null;

/** Hodômetro de agora: o do painel do carro (escuta CAN) durante a captura, senão o Total do app. */
function currentOdometerKm() {
  const can = lastState && lastState.running && lastState.readings ? lastState.readings.odometer_km : null;
  if (Number.isFinite(can)) return can;
  const s = parse(bridge.getSettings(), {});
  return Number.isFinite(s.odometerKm) ? s.odometerKm : null;
}

/** Novo abastecimento: o hodômetro já vem preenchido e pode ser corrigido. */
function prefillFuelOdometer() {
  if (fuEditingId != null || $('fu-odo').value || document.activeElement === $('fu-odo')) return;
  const km = currentOdometerKm();
  if (km != null) $('fu-odo').value = String(Math.round(km));
}

/** Consumo oficial combinado (55 % cidade, 45 % estrada) do combustível do intervalo; null sem referência ou mistura. */
function fuReferenceFor(type) {
  const r = meta.fuel && meta.fuel.reference;
  if (!r) return null;
  if (type === 'gasoline' || type === 'gasoline_premium') return r.gasolineCombined;
  if (type === 'ethanol') return r.ethanolCombined;
  return null;
}

/** Referência oficial do modelo (perfil), para comparar com o medido. */
function renderReference() {
  const r = meta.fuel && meta.fuel.reference;
  const el = $('fu-reference');
  el.hidden = !r;
  if (!r) return;
  const pair = (c, h) => (c != null && h != null ? `${fmt(c, 1)} 市区、${fmt(h, 1)} 高速` : null);
  const parts = [
    pair(r.gasolineCity, r.gasolineHighway) ? `汽油 ${pair(r.gasolineCity, r.gasolineHighway)}` : null,
    pair(r.ethanolCity, r.ethanolHighway) ? `乙醇燃料 ${pair(r.ethanolCity, r.ethanolHighway)}` : null,
  ].filter(Boolean);
  // A gasolina vem do app já corrigida da E22 do ensaio para o teor de hoje (energia por litro)
  const adj = r.gasolineAdjustPct != null && pair(r.gasolineCity, r.gasolineHighway)
    ? ` 汽油已按当前实际油品修正${r.gasolineEthanolPct != null ? `（E${fmt(r.gasolineEthanolPct, 0)}）` : ''}：Inmetro 测试时使用的乙醇比例为 E${fmt(r.gasolineTestEthanolPct != null ? r.gasolineTestEthanolPct : 22, 0)}，每升能量变化 ${r.gasolineAdjustPct >= 0 ? '+' : '−'}${fmt(Math.abs(r.gasolineAdjustPct), 1)}%。`
    : '';
  el.textContent = `官方油耗（${r.source}）：${parts.join('；')} km/l。${adj} 单一燃料的每个区间仅与该燃料的综合平均油耗（55% 市区、45% 高速）比较。`;
}

async function loadFuel() {
  prefillFuelOdometer();
  const seq = ++fuelSeq;
  const json = await nativeAsync((id) => bridge.getFuelUps(id)).catch(() => null);
  if (seq !== fuelSeq) return; // outra atualização começou depois desta
  const data = parse(json, { items: [], summary: {}, intervals: [] });
  const s = data.summary || {};
  const last = data.intervals[0];
  // Valor que ainda não dá para calcular: frase curta do que falta, no lugar de "--"
  const tile = (id, v, missing) => { const b = $(id); setNum(b, v != null ? v : missing); b.classList.toggle('missing', v == null); };
  tile('fu-kml', s.avgKmPerL != null ? fmt(s.avgKmPerL, 1) + ' km/l' : null, '还需第 2 次加满');
  $('fu-kml-note').textContent = last ? `上次：${fmt(last.kmPerL, 1)} km/l` : s.avgKmPerL != null ? '各次加满之间' : '';
  tile('fu-rkm', s.costPerKm != null ? brl(s.costPerKm) : null, '需填已付金额');
  const months = Object.entries(s.costByMonth || {});
  const cur = months.length ? months[months.length - 1] : null;
  tile('fu-month', cur ? brl(cur[1]) : null, '本月暂无');
  $('fu-month-note').textContent = cur ? cur[0].split('-').reverse().join('/') : '';
  $('fu-rkm-note').textContent = s.totalCost ? `${brl(s.totalCost)} 总计` : '';
  $('fu-breakeven').textContent = s.ethanolBreakEven != null
    ? `当乙醇燃料价格低于汽油价格的 ${fmt(s.ethanolBreakEven * 100, 0)}% 时，本车使用乙醇燃料更划算（按实测油耗计算）。`
    : '请记录加满乙醇燃料和加满汽油的加油记录，以计算本车使用乙醇燃料何时更划算。';

  renderReference();

  renderCalibration(data.calibration);
  renderCalibration(data.calibrationEthanol, '-e');
  renderEthanolHint(data.ethanolHint);

  const ib = $('fu-intervals');
  ib.innerHTML = data.intervals.length ? '' : '<p class="muted small">需要两次带里程表读数的加满记录。</p>';
  data.intervals.forEach((iv) => {
    const el = document.createElement('div');
    el.className = 'item';
    let est = '';
    if (iv.estimatedLiters != null) {
      const diff = (iv.estimatedLiters / iv.liters - 1) * 100;
      est = html`<span class="${Math.abs(diff) <= 5 ? 'delta-ok' : 'delta-warn'}">应用估算 ${fmt(iv.estimatedLiters, 1)} L（${diff > 0 ? '+' : ''}${fmt(diff, 0)}%）</span>`;
    }
    // Comparação com o consumo oficial (Inmetro), só nos intervalos de um combustível só
    const ref = fuReferenceFor(iv.fuelType);
    const dRef = ref ? (iv.kmPerL / ref - 1) * 100 : null;
    const vsRef = ref ? html`<span>${dRef >= 0 ? '+' : '−'}${fmt(Math.abs(dRef), 0)}% 较 Inmetro 公布值（${fmt(ref, 1)} km/l）</span>` : '';
    el.innerHTML = html`<b>${fmt(iv.kmPerL, 1)} km/l</b> · ${fmt(iv.km, 0)} km · ${fmt(iv.liters, 2)} L · ${FUEL_NAMES[iv.fuelType] || iv.fuelType}
      <div class="kv"><span>${dt(iv.from)} → ${dt(iv.to)}</span><span>${brl(iv.costPerKm)}/km</span>${est}${vsRef}</div>`;
    ib.appendChild(el);
  });

  fuItems = Object.fromEntries(data.items.map((f) => [String(f.id), f]));
  const lb = $('fu-list');
  lb.innerHTML = html`${data.items.length ? '' : emptyState('fuel', '尚无加油记录', '请在上方表单中记录每次加油。有两次加满记录后，应用即可计算实测油耗和每公里成本。')}`;
  data.items.forEach((f) => {
    const el = document.createElement('div');
    el.className = 'item';
    el.innerHTML = html`<b>${dt(f.timestamp)}</b> · ${fmt(f.liters, 3)} L · ${brl(f.totalPrice)}${f.fullTank ? ' · 加满' : ' · 未加满'}
      <div class="kv"><span>${f.odometerKm != null ? fmt(f.odometerKm, 0) + ' km' : '无里程表读数'}</span><span>${brl(f.pricePerLiter, 3)}/L</span>
      <span>${FUEL_NAMES[f.fuelType] || f.fuelType}${f.ethanolPct != null ? ' ' + fmt(f.ethanolPct, 0) + '% 乙醇' : ''}</span><span>${f.station || ''}</span></div>
      <div class="actions"><button class="btn btn-small" data-fu-edit="${f.id}">编辑</button>
      <button class="btn btn-small btn-danger-outline" data-fu-delete="${f.id}">删除</button></div>`;
    lb.appendChild(el);
  });
  refreshFuelWhen();
  loadFuelSync();
}

/* ---------------------------------------------------------------- Painel web */
/** O painel é espelho do app: a lista inteira vai junto, com edições e exclusões. */
let fuSyncRecheck = null;
async function loadFuelSync(again) {
  const s = parse(await nativeAsync((id) => bridge.getFuelSyncStatus(id)).catch(() => null), { paired: false });
  // Ao salvar, o app já envia sozinho: confere de novo em alguns segundos em vez de deixar "aguardando".
  clearTimeout(fuSyncRecheck);
  if (s.paired && !s.inSync && !again) fuSyncRecheck = setTimeout(() => loadFuelSync(true), 4000);
  $('fu-sync').disabled = !s.paired;
  $('fu-sync-status').textContent = !s.paired ? '请在 设置 → 连接 → 远程遥测 中配对此车辆，以便在面板中查看。'
    : s.inSync ? `面板已更新${s.sentAt ? '于 ' + dt(s.sentAt) : ''}。` : '更改正在等待发送到面板。';
}

$('fu-sync').addEventListener('click', async () => {
  const btn = $('fu-sync');
  btn.disabled = true;
  btn.textContent = '正在发送…';
  const res = await nativeAsync((id) => bridge.sendFuelUpsNow(id)).catch((e) => e.message);
  btn.textContent = '发送到面板';
  okOrToast(res, '加油记录已发送到面板。');
  loadFuelSync();
});

/* Data e hora do abastecimento: acompanha o relógio até o usuário editar (senão um registro feito
   horas depois sairia com o horário do anterior e não acertaria o tanque). */
let fuWhenEdited = false;
function refreshFuelWhen() {
  if (!fuWhenEdited) $('fu-when').value = localInput(Date.now());
}
$('fu-when').addEventListener('input', () => { fuWhenEdited = true; });
setInterval(refreshFuelWhen, 30000);
refreshFuelWhen();
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshFuelWhen(); });

// Pista do % de etanol medida na primeira viagem depois do último abastecimento
let fuHint = null;
function renderEthanolHint(h) {
  fuHint = h;
  $('fu-ethanol-hint').hidden = !h;
  if (!h) return;
  const sinal = (x) => (x > 0 ? '偏高' : '偏低');
  const salto = `混合气请求的燃油${sinal(h.shift)} ${fmt(Math.abs(h.shift), 0)}%`;
  const esperado = `按所填信息（加油站燃油在油箱中的乙醇比例为 ${fmt(h.informed, 0)}%），预计${sinal(h.expected)} ${fmt(Math.abs(h.expected), 0)}%`;
  $('fu-hint-text').textContent = h.mismatch
    ? `自 ${dt(h.refuelAt)} 加油后，${salto}；${esperado}。油箱中加油站的乙醇比例似乎约为 ${fmt(h.estimated, 0)}%：请核对实际加入的燃油（加油站可能供应其他混合比例）。`
    : `自 ${dt(h.refuelAt)} 加油后，${salto}，与按所填信息（油箱中加油站的乙醇比例为 ${fmt(h.informed, 0)}%）得出的预期接近。`;
  $('fu-hint-apply').hidden = !h.mismatch;
  if (h.mismatch) $('fu-hint-apply').textContent = `将油箱乙醇比例设为 ${fmt(h.estimated, 0)}%`;
}
holdToConfirm($('fu-hint-apply'), () => {
  if (!fuHint) return;
  bridge.setEthanolPercent(Math.round(fuHint.estimated));
  toast(`油箱混合比例：加油站乙醇比例 ${fmt(fuHint.estimated, 0)}%。油耗将按此比例计算。`);
  loadFuel();
});

// Uma calibração por combustível: '' = gasolina, '-e' = etanol (tanque com metade ou mais de etanol da bomba)
const fuCal = { '': null, '-e': null };
function renderCalibration(c, sfx = '') {
  fuCal[sfx] = c;
  if (!c) { $('fu-calibration' + sfx).hidden = true; return; }
  $('fu-calibration' + sfx).hidden = false;
  const pct = (x) => (x > 0 ? '+' : '') + fmt(x * 100, 1) + '%';
  const ethanol = sfx === '-e';
  const factor = ethanol && !c.own
    ? `无独立修正：沿用汽油的修正（系数 ${fmt(c.factor, 3)}）。`
    : `当前系数：${fmt(c.factor, 3)}${(c.factor !== 1 || ethanol) && c.since ? '（自 ' + dt(c.since) + ' 起）' : '（配置档案默认值）'}。`;
  let msg;
  if (c.suggested != null) {
    msg = `在 ${c.used} 个区间内，应用估算值与实际升数相比${pct(c.deviation)}。建议修正：系数 ${fmt(c.suggested, 3)}。`;
  } else if (c.missing > 0) {
    msg = `还需 ${c.missing} 个由应用记录油耗的加满区间，才能建议修正` +
      (c.used ? `（目前 ${c.used} 个，偏差 ${pct(c.deviation)}）` : '') + '.';
  } else {
    msg = `在 ${c.used} 个区间内，应用估算值与实际升数相差 ${pct(c.deviation)}：无需修正。`;
  }
  if (c.ignored) msg += ` 已忽略 ${c.ignored} 个差异过大的区间。`;
  // Todos os intervalos juntos (Kalman pelos litros de cada um): o fator e a incerteza
  const k = c.combined;
  if (k && k.used >= 2) msg += ` 合并全部区间并按升数加权：系数 ${fmt(k.factor, 3)} ± ${fmt(k.uncertainty95Pct, 1)}%。`;
  $('fu-cal-text' + sfx).textContent = msg + ' ' + factor;
  $('fu-cal-apply' + sfx).hidden = c.suggested == null;
  if (c.suggested != null) $('fu-cal-apply' + sfx).textContent = `应用系数 ${fmt(c.suggested, 3)}`;
  $('fu-cal-reset' + sfx).hidden = ethanol ? !c.own : c.factor === 1;
}
holdToConfirm($('fu-cal-apply'), () => {
  const c = fuCal[''];
  if (!c || c.suggested == null) return;
  okOrToast(bridge.setFuelCorrection(c.suggested), `系数 ${fmt(c.suggested, 3)} 已应用于汽油油耗。`);
  loadFuel();
});
holdToConfirm($('fu-cal-reset'), () => {
  okOrToast(bridge.setFuelCorrection(1), '油耗仅按配置档案计算（系数 1,000）。');
  loadFuel();
});
holdToConfirm($('fu-cal-apply-e'), () => {
  const c = fuCal['-e'];
  if (!c || c.suggested == null) return;
  okOrToast(bridge.setFuelCorrectionEthanol(c.suggested), `系数 ${fmt(c.suggested, 3)} 已应用于乙醇燃料油耗。`);
  loadFuel();
});
holdToConfirm($('fu-cal-reset-e'), () => {
  okOrToast(bridge.setFuelCorrectionEthanol(0), '乙醇燃料已恢复使用汽油的修正。');
  loadFuel();
});

// Litros, valor pago e preço por litro: os dois últimos digitados mandam e o terceiro é calculado
// (litros × preço = valor; valor ÷ litros = preço; valor ÷ preço = litros).
const num = (id) => { const v = parseFloat(String($(id).value).replace(',', '.')); return Number.isFinite(v) ? v : null; };
const FU_TRIO = ['fu-liters', 'fu-total', 'fu-ppl'];
let fuDigitados = ['fu-liters', 'fu-total'];   // do mais recente ao mais antigo; o que falta é o calculado
function fuCalcula(id) {
  fuDigitados = [id, ...fuDigitados.filter((x) => x !== id)].slice(0, 2);
  const alvo = FU_TRIO.find((x) => !fuDigitados.includes(x));
  const l = num('fu-liters'), t = num('fu-total'), p = num('fu-ppl');
  if (alvo === 'fu-total' && l > 0 && p > 0) $('fu-total').value = (l * p).toFixed(2);
  else if (alvo === 'fu-ppl' && l > 0 && t > 0) $('fu-ppl').value = (t / l).toFixed(3);
  else if (alvo === 'fu-liters' && t > 0 && p > 0) $('fu-liters').value = (t / p).toFixed(3);
}
FU_TRIO.forEach((id) => $(id).addEventListener('input', () => fuCalcula(id)));
$('fu-type').addEventListener('change', (e) => { $('fu-eth-wrap').hidden = e.target.value !== 'mix'; });
$('fu-save').addEventListener('click', async () => {
  // Sem escolha pronta: o consumo real e a calibração dependem de saber se o tanque foi completado
  if (!$('fu-fill-full').checked && !$('fu-fill-partial').checked) {
    toast('请选择加满油箱或未加满。', true);
    $('fu-fill').scrollIntoView({ block: 'center' });
    return;
  }
  const when = fuWhenEdited && $('fu-when').value ? new Date($('fu-when').value).getTime() : Date.now();
  const json = JSON.stringify({
    timestamp: when, odometerKm: num('fu-odo'), liters: num('fu-liters'), totalPrice: num('fu-total'), pricePerLiter: num('fu-ppl'),
    fuelType: $('fu-type').value, ethanolPct: $('fu-type').value === 'mix' ? num('fu-eth') : null,
    fullTank: $('fu-fill-full').checked, station: $('fu-station').value,
  });
  $('fu-save').disabled = true; // evita salvar duas vezes com toques repetidos
  const editing = fuEditingId;
  const res = await (editing != null
    ? nativeAsync((id) => bridge.updateFuelUp(id, editing, json))
    : nativeAsync((id) => bridge.addFuelUp(id, json))).catch((err) => err.message);
  $('fu-save').disabled = false;
  const [status, info] = String(res).split('|');
  $('fu-result').textContent = status === 'ok' ? (editing != null ? '修改已保存。' : '加油记录已保存。') + (info ? ' ' + info + '.' : '') : res;
  const kindText = $('fu-fill-full').checked ? '加满' : '未加满';
  toast(status === 'ok' ? (editing != null ? `修改已保存（${kindText}）。` : `加油记录已保存（${kindText}）。`) : res, status !== 'ok');
  if (status === 'ok') {
    ['fu-odo', 'fu-liters', 'fu-total', 'fu-ppl', 'fu-eth', 'fu-station'].forEach((id) => { $(id).value = ''; });
    resetFuelForm();
    fuWhenEdited = false;
    loadFuel();
  }
});
$('fu-list').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-fu-delete]');
  if (!b || !confirm('删除这条加油记录？')) return;
  const res = await nativeAsync((id) => bridge.deleteFuelUp(id, Number(b.dataset.fuDelete))).catch((err) => err.message);
  if (res !== 'ok') alert(res);
  loadFuel();
});
$('fu-export').addEventListener('click', async () => {
  const r = await nativeAsync((id) => bridge.exportFuelUps(id)).catch((err) => err.message);
  if (r !== 'ok') alert(r);
});
$('fu-pick').addEventListener('click', () => bridge.pickFuelCsv());
window.onFuelCsvPicked = (r) => {
  if (r.ok) $('fu-csv').value = r.text;
  const lines = r.ok ? r.text.split(/\r?\n/).filter((l) => l.trim()).length - 1 : 0;
  $('fu-import-result').textContent = r.ok ? `文件已加载：${lines} 行。请核对后点击导入。` : '错误：' + r.error;
  $('fu-import-result').style.color = r.ok ? '' : 'var(--red)';
};
$('fu-import').addEventListener('click', async () => {
  const replace = $('fu-replace').checked;
  if (replace && !confirm('删除此车辆的全部加油记录，仅保留 CSV 中的记录？')) return;
  const csv = $('fu-csv').value;
  $('fu-import').disabled = true;
  const r = parse(await nativeAsync((id) => bridge.importFuelUps(id, csv, replace)).catch(() => null), { ok: false, error: '响应无效' });
  $('fu-import').disabled = false;
  $('fu-import-result').textContent = r.ok
    ? `已导入 ${r.added} 条，${r.skipped} 条已存在${r.removed ? `，已替换 ${r.removed} 条` : ''}。` : '错误：' + r.error;
  $('fu-import-result').style.color = r.ok ? 'var(--accent)' : 'var(--red)';
  if (r.ok) { $('fu-csv').value = ''; $('fu-replace').checked = false; loadFuel(); }
});


/* ---------------------------------------------------------------- Editar */
function resetFuelForm() {
  ['fu-odo', 'fu-liters', 'fu-total', 'fu-ppl', 'fu-eth', 'fu-station'].forEach((id) => { $(id).value = ''; });
  $('fu-fill-full').checked = false;
  $('fu-fill-partial').checked = false;
  $('fu-type').value = 'gasoline';
  $('fu-eth-wrap').hidden = true;
  fuEditingId = null;
  fuWhenEdited = false;
  fuDigitados = ['fu-liters', 'fu-total'];
  refreshFuelWhen();
  $('fu-save').textContent = '保存加油记录';
  $('fu-cancel').hidden = true;
}

/** Preenche o formulário com o registro escolhido; salvar atualiza em vez de criar outro. */
function editFuelUp(f) {
  fuEditingId = f.id;
  fuWhenEdited = true;
  $('fu-when').value = localInput(f.timestamp);
  const val = (v, d) => (v == null ? '' : Number(v).toFixed(d));
  $('fu-odo').value = val(f.odometerKm, 0);
  $('fu-liters').value = val(f.liters, 3);
  $('fu-total').value = val(f.totalPrice, 2);
  $('fu-ppl').value = val(f.pricePerLiter, 3);
  fuDigitados = ['fu-liters', 'fu-total'];
  $('fu-type').value = f.fuelType;
  $('fu-eth-wrap').hidden = f.fuelType !== 'mix';
  $('fu-eth').value = val(f.ethanolPct, 0);
  $('fu-fill-full').checked = !!f.fullTank;
  $('fu-fill-partial').checked = !f.fullTank;
  $('fu-station').value = f.station || '';
  $('fu-save').textContent = '保存修改';
  $('fu-cancel').hidden = false;
  $('fu-result').textContent = '正在编辑 ' + dt(f.timestamp) + ' 的加油记录。保存时不会改变油箱液位。';
  $('fu-when').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

$('fu-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-fu-edit]');
  const f = b && fuItems[b.dataset.fuEdit];
  if (f) editFuelUp(f);
});
$('fu-cancel').addEventListener('click', () => {
  resetFuelForm();
  $('fu-result').textContent = '';
  toast('已取消编辑。');
});
