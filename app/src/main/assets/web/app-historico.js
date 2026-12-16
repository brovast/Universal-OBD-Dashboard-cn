'use strict';
/* Histórico de viagens e falhas. Os arquivos app-*.js compartilham o escopo global e são carregados em ordem (index.html). */
/* ---------------------------------------------------------------- Histórico */
const REASONS = {
  user_stop: '用户结束', bluetooth_disconnected: '蓝牙已断开', ignition_off: '点火开关已关闭',
  idle_timeout: '长时间静止', idle_confirmed: '长时间静止（已确认）', adapter_unreachable: '适配器无法访问',
  ignition_not_detected: '未检测到点火',
  interrupted: '已中断',
};
const dt = (ms) => new Date(ms).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

let historySeq = 0;

/* Totais guardados das viagens apagadas, por parte, cada uma com o seu Zerar (o mesmo desenho do selo) */
const KEPT_PARTS = [
  ['trips', '已保存行程', '应用里程表和行车电脑',
    (k) => `${fmt(k.trips)} ${k.trips === 1 ? '次行程' : '次行程'} · ${fmt(k.km, 0)} km`],
  ['fuel', '已保存油耗', '满箱之间的估算油耗',
    (k) => `发动机运行 ${fmt(k.fuelMinutes)} 分钟，耗油 ${fmt(k.fuelLiters, 1)} L`],
  ['speed', '已保存车速', '车速修正建议（ECU × GPS）',
    (k) => `${fmt(k.speedSamples)} 条读数`],
];
const KEPT_COUNT = { trips: (k) => k.trips, fuel: (k) => k.fuelMinutes, speed: (k) => k.speedSamples };

async function loadKept() {
  const k = parse(await nativeAsync((id) => bridge.getKeptSummary(id)).catch(() => '{}'), {});
  const list = $('kept-list');
  list.textContent = '';
  for (const [id, nome, uso, quanto] of KEPT_PARTS) {
    const box = document.createElement('div');
    box.className = 'health-sub';
    const head = document.createElement('div');
    head.className = 'esp-head';
    const b = document.createElement('b');
    b.textContent = nome;
    const side = document.createElement('span');
    side.className = 'hl-side';
    const tem = (KEPT_COUNT[id](k) || 0) > 0;
    if (tem) {
      const z = document.createElement('button');
      z.className = 'pill hl-zero';
      z.dataset.keptZero = id;
      z.textContent = '清零';
      z.setAttribute('aria-label', `清零${nome.toLowerCase()}`);
      side.append(z);
    }
    const pill = document.createElement('span');
    pill.className = tem ? 'pill pill-ok' : 'pill';
    pill.textContent = tem ? '已保存' : '空';
    side.append(pill);
    head.append(b, side);
    const p = document.createElement('p');
    p.className = 'small muted';
    p.textContent = tem ? `${quanto(k)}：${uso}。` : `无保存数据：${uso}。`;
    box.append(head, p);
    list.appendChild(box);
  }
}

$('kept-list').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-kept-zero]');
  if (!b) return;
  const parte = KEPT_PARTS.find((p) => p[0] === b.dataset.keptZero);
  if (!confirm(`清零${parte[1].toLowerCase()}？这部分将不再计入${parte[2]}；其他部分不受影响。此操作无法撤销。`)) return;
  const res = await nativeAsync((id) => bridge.clearKeptPart(id, parte[0])).catch((err) => err.message);
  $('history-result').textContent = res === 'ok' ? `${parte[1]}：已清零。` : res;
  loadKept();
});

async function loadHistory() {
  $('ask-ai').hidden = !aiReady();
  const seq = ++historySeq;
  const [tripsJson, dtcsJson] = await Promise.all([
    nativeAsync((id) => bridge.getTrips(id, 50)).catch(() => '[]'),
    nativeAsync((id) => bridge.getDtcHistory(id, 100)).catch(() => '[]'),
  ]);
  if (seq !== historySeq) return; // outra atualização começou depois desta
  loadKept();
  const trips = parse(tripsJson, []);
  const box = $('trips');
  box.innerHTML = html`${trips.length ? '' : emptyState('route', '尚无行程', '每次采集都会在此生成一条行程，包含距离、油耗和轨迹。点击“启动”，或通过蓝牙触发器在车辆启动时自动开始。')}`;
  trips.forEach((t) => {
    const mins = t.endTime ? Math.round((t.endTime - t.startTime) / 60000) : null;
    const el = document.createElement('div');
    el.className = 'item';
    el.innerHTML = html`<b>${dt(t.startTime)}</b> · ${fmt(t.distanceKm, 1)} km${mins != null ? ` · ${mins} min` : ' · 进行中'}
      <div class="kv"><span>最高车速 ${fmt(t.maxSpeedKmh)} km/h</span><span>最高 RPM ${fmt(t.maxRpm)}</span>
      <span>最高温度 ${fmt(t.maxCoolantC)} °C</span><span>最低电压 ${fmt(t.minVoltage, 1)} V</span>
      <span>${fmt(t.fuelUsedL, 2)} L</span><span>${REASONS[t.endReason] || t.endReason || ''}</span></div>
      <div class="actions"><button class="btn btn-small" data-summary="${t.id}">总览</button>
      <button class="btn btn-small" data-export="csv" data-trip="${t.id}">导出（.csv）</button>
      <button class="btn btn-small" data-export="gpx" data-trip="${t.id}">导出（.gpx）</button>
      <button class="btn btn-small" data-export="vbo" data-trip="${t.id}">导出（.vbo）</button>
      <button class="btn btn-small" data-export="kml" data-trip="${t.id}">导出（.kml）</button>
      <button class="btn btn-small btn-danger-outline" data-delete-trip="${t.id}">删除</button></div>`;
    if (aiReady() && t.distanceKm >= 0.5) {
      const b = document.createElement('button');
      b.className = 'btn btn-small';
      b.textContent = '用 AI 分析';
      b.addEventListener('click', () => analyzeTrip(t));
      el.querySelector('.actions').prepend(b);
    }
    box.appendChild(el);
  });

  const dtcs = parse(dtcsJson, []);
  const dbox = $('dtc-history');
  dbox.innerHTML = html`${dtcs.length ? '' : emptyState('check', '暂无故障记录', '采集期间 ECU 报告的故障码会连同日期和时间保存在此处。')}`;
  dtcs.forEach((d) => {
    const el = document.createElement('div');
    el.className = 'item';
    const geo = d.lat != null ? html`<a href="https://maps.google.com/?q=${Number(d.lat)},${Number(d.lon)}">${Number(d.lat).toFixed(5)}, ${Number(d.lon).toFixed(5)}</a>` : '无 GPS';
    const desc = dtcText(d.code);
    el.innerHTML = html`<b>${d.code}</b> · ${d.kind === 'CONFIRMED' ? '已确认' : '待定'} · ${dt(d.detectedAt)}
      ${desc ? html`<div class="small">${desc}</div>` : ''}
      <div class="kv"><span>${fmt(d.rpm)} RPM</span><span>${fmt(d.speedKmh)} km/h</span>
      <span>负荷 ${fmt(d.engineLoadPct)}%</span><span>${fmt(d.coolantC)} °C</span><span>${geo}</span></div>`;
    if (d.ecuFrame && Object.keys(d.ecuFrame).length) {
      const names = Object.fromEntries((meta.outputs || []).map((o) => [o.id, o]));
      const parts = Object.entries(d.ecuFrame).map(([id, v]) => {
        const o = names[id];
        return o ? `${o.name} ${fmt(v, o.decimals)} ${o.unit}` : `${id} ${fmt(v, 1)}`;
      });
      el.insertAdjacentHTML('beforeend', html`<div class="small muted">ECU 记录的定格数据：${parts.join(' · ')}</div>`);
    }
    if (aiReady()) {
      const b = document.createElement('button');
      b.className = 'btn btn-small';
      b.textContent = '用 AI 分析';
      // Só os campos da falha: o GPS do item não vai junto (o app também filtra do lado nativo).
      b.addEventListener('click', () => explainDtc({ code: d.code, kind: d.kind, description: dtcText(d.code), rpm: d.rpm, speedKmh: d.speedKmh, engineLoadPct: d.engineLoadPct, coolantC: d.coolantC, ecuFrame: d.ecuFrame }));
      const actions = document.createElement('div');
      actions.className = 'actions';
      actions.appendChild(b);
      el.appendChild(actions);
    }
    dbox.appendChild(el);
  });
}
