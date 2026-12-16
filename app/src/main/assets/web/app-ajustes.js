'use strict';
/* Ajustes: perfil, combustível e arquivos de diagnóstico. Os arquivos app-*.js compartilham o escopo global e são carregados em ordem (index.html). */
/* ---------------------------------------------------------------- Ajustes */
/* ---------------------------------------------------------------- Veículo */
let vehicles = { list: [], selected: '' };

function profileLabel(p) {
  return `${p.vehicleName} (${p.ecuModel})${p.source === 'user' ? ' • 已导入' : ''}`;
}

function loadVehicles(profiles) {
  vehicles = parse(bridge.getVehicles(), { list: [], selected: '' });
  const sel = $('vehicle-select');
  sel.replaceChildren();
  vehicles.list.forEach((v) => {
    const o = document.createElement('option');
    o.value = v.id;
    o.textContent = [v.name, v.yearLabel, v.plate].filter(Boolean).join(' · ');
    o.selected = v.id === vehicles.selected;
    sel.appendChild(o);
  });
  const cur = vehicles.list.find((v) => v.id === vehicles.selected) || {};
  $('vehicle-name').value = cur.name || '';
  $('vehicle-plate').value = cur.plate || '';
  $('vehicle-manufacture-year').value = cur.manufactureYear ?? '';
  $('vehicle-model-year').value = cur.modelYear ?? '';
  $('vehicle-delete').disabled = vehicles.list.length < 2;
  const np = $('vehicle-new-profile');
  np.replaceChildren();
  profiles.forEach((p) => {
    const o = document.createElement('option');
    o.value = p.id;
    o.textContent = profileLabel(p);
    np.appendChild(o);
  });
}

function vehicleMessage(text, isError) {
  $('vehicle-result').textContent = text;
  $('vehicle-result').style.color = isError ? 'var(--danger, #e5484d)' : '';
  toast(text, isError);
}

/** Tudo o que a tela mostra muda com o veículo: perfil, mostradores, ajustes e telemetria remota. */
function vehicleChanged(message) {
  meta = parse(bridge.getProfileMeta(), meta);
  setupGauge();
  Dash.setMeta(meta);
  loadSettings();
  if (typeof remoteRefresh === 'function') remoteRefresh();
  vehicleMessage(message, false);
}

$('vehicle-select').addEventListener('change', (e) => {
  const res = bridge.selectVehicle(e.target.value);
  if (res !== 'ok') { vehicleMessage(res, true); loadSettings(); return; }
  vehicleChanged('已切换车辆。');
});
$('vehicle-save').addEventListener('click', () => {
  // Os anos primeiro: com um ano inválido, nada é salvo
  const years = bridge.setVehicleYears($('vehicle-manufacture-year').value, $('vehicle-model-year').value);
  if (years !== 'ok') { vehicleMessage(years, true); return; }
  const res = bridge.renameVehicle($('vehicle-name').value, $('vehicle-plate').value);
  if (res !== 'ok') { vehicleMessage(res, true); return; }
  loadSettings();
  vehicleMessage('已保存。', false);
});
$('vehicle-new').addEventListener('click', () => {
  $('vehicle-new-form').hidden = !$('vehicle-new-form').hidden;
  if (!$('vehicle-new-form').hidden) $('vehicle-new-name').focus();
});
$('vehicle-new-add').addEventListener('click', () => {
  const res = bridge.addVehicle($('vehicle-new-name').value, $('vehicle-new-profile').value, $('vehicle-new-plate').value);
  if (res !== 'ok') { vehicleMessage(res, true); return; }
  // O novo veículo já está em uso: os anos vão para ele (com ano inválido, o veículo fica sem ano e o aviso aparece)
  const years = bridge.setVehicleYears($('vehicle-new-manufacture-year').value, $('vehicle-new-model-year').value);
  $('vehicle-new-form').hidden = true;
  $('vehicle-new-name').value = '';
  $('vehicle-new-plate').value = '';
  $('vehicle-new-manufacture-year').value = '';
  $('vehicle-new-model-year').value = '';
  if (years !== 'ok') { vehicleChanged('车辆已添加并正在使用。' + years + ' 请修正下方年份并保存。'); return; }
  vehicleChanged('车辆已添加并正在使用。请在下方填写其里程表读数、油箱液位和适配器。');
});
$('vehicle-delete').addEventListener('click', async () => {
  const others = vehicles.list.filter((v) => v.id !== vehicles.selected);
  if (!others.length) return;
  const names = others.map((v, i) => `${i + 1}. ${v.name}`).join('\n');
  const pick = prompt(`要删除哪辆车？请输入编号。\n${names}\n\n正在使用的车辆无法删除。`);
  const target = others[Number(pick) - 1];
  if (!target) return;
  if (!confirm(`删除“${target.name}”及其行程、故障、加油记录和设置？此操作无法撤销。`)) return;
  const res = await nativeAsync((id) => bridge.deleteVehicle(id, target.id)).catch((err) => err.message);
  if (res !== 'ok') { vehicleMessage(res, true); return; }
  loadSettings();
  vehicleMessage('车辆已删除。', false);
});

/**
 * Ajustes em subtelas: a tela inicial (#settings-home) tem o Pronto para viajar e o menu das seções; cada
 * item abre a sua subtela (#sub-*), com voltar no topo e pelo Voltar do Android (appBack). Os cartões e
 * os campos são os mesmos de antes: só mudaram de lugar.
 */
let settingsSub = null;

function showSettingsHome() {
  document.querySelectorAll('.settings-sub').forEach((el) => { el.hidden = true; });
  $('settings-home').hidden = false;
  const voltou = settingsSub;
  settingsSub = null;
  renderSettingsMenu();
  if (voltou) {
    const item = document.querySelector(`.settings-item[data-sub="${voltou}"]`);
    if (item) item.focus({ preventScroll: true });
  }
  $('tab-settings').closest('main').scrollTop = 0;
}

function openSettingsSub(name) {
  const sub = $('sub-' + name);
  if (!sub) return;
  $('settings-home').hidden = true;
  document.querySelectorAll('.settings-sub').forEach((el) => { el.hidden = el !== sub; });
  settingsSub = name;
  $('tab-settings').closest('main').scrollTop = 0;
  const back = sub.querySelector('.sub-back');
  if (back) back.focus({ preventScroll: true });
}

/** Abre os Ajustes na subtela que tem [el] e rola até ele (roteiro de boas-vindas, "Corrigir" do Pronto para viajar). */
function showInSettings(el, block = 'center') {
  if (!el) return;
  const tab = document.querySelector('.tab[data-tab="settings"]');
  if (tab && !tab.classList.contains('active')) tab.click();
  const sub = el.closest('.settings-sub');
  if (sub) openSettingsSub(sub.id.replace(/^sub-/, '')); else showSettingsHome();
  const smooth = !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  setTimeout(() => el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block }), 60);
}

/** Linha de resumo de cada seção, com o que já está na tela (sem perguntar nada ao app). */
function renderSettingsMenu() {
  const opt = (id) => { const sel = $(id); return sel && sel.selectedOptions[0] ? sel.selectedOptions[0].textContent : ''; };
  const set = (k, text) => { const el = $('sum-' + k); if (el) el.textContent = text; };
  set('veiculo', opt('vehicle-select') || '车辆、里程表、燃油和配置档案');
  const obd = $('adapter-names').value.trim();
  const esp = $('can-card').hidden ? '' : opt('can-adapter');
  set('conexoes', [obd ? 'OBD：' + obd : '未选择 OBD 适配器', esp && '监听：' + esp].filter(Boolean).join(' · '));
  const alarmes = $('alarm-list').querySelectorAll('.item').length;
  set('painel', ['主题 ' + (opt('app-theme') || '').split(' (')[0].toLowerCase(), alarmes ? `${alarmes} 条警报` : '无警报'].join(' · '));
  set('calibracao', '运动、指南针、手机和蓄电池');
  set('diagnostico', $('diag-enabled').checked ? '诊断记录已开启' : '诊断记录已关闭');
  set('dados', '完整备份和 AI 助手');
}

document.querySelectorAll('.settings-item[data-sub]').forEach((b) => b.addEventListener('click', () => openSettingsSub(b.dataset.sub)));
document.querySelectorAll('.sub-back').forEach((b) => b.addEventListener('click', showSettingsHome));

/**
 * Voltar do Android (MainActivity): fecha o que estiver por cima, um passo por vez. true = tratado aqui;
 * false = nada aberto, o sistema segue (sai do app).
 */
window.appBack = function appBack() {
  const dialogs = [...document.querySelectorAll('dialog[open]')];
  if (dialogs.length) {
    const d = dialogs[dialogs.length - 1];
    if (d.dispatchEvent(new Event('cancel', { cancelable: true }))) d.close();
    return true;
  }
  // Painéis por cima da tela (Sobre, Assistente IA, Roteiro, ajuda): o próprio botão Fechar, que faz a limpeza de cada um
  const paineis = [...document.querySelectorAll('.ai-panel:not([hidden])')];
  if (paineis.length) {
    const fechar = paineis[paineis.length - 1].querySelector('[id$="-close"]');
    if (fechar) { fechar.click(); return true; }
  }
  if (typeof moreMenu !== 'undefined' && !moreMenu.hidden) { setMoreOpen(false); return true; }
  if (settingsSub && $('tab-settings').classList.contains('active')) { showSettingsHome(); return true; }
  return false;
};

function loadSettings() {
  queueMicrotask(renderSettingsMenu);
  loadAiSettings();
  const profiles = parse(bridge.listProfiles(), []);
  loadVehicles(profiles);
  const sel = $('profile-select');
  sel.replaceChildren();
  profiles.forEach((p) => {
    const o = document.createElement('option');
    o.value = p.id;
    o.textContent = profileLabel(p);
    o.selected = p.selected;
    sel.appendChild(o);
  });
  $('profile-info').textContent = meta.engine ? `${meta.engine} · ${meta.protocol}` : '';

  const s = parse(bridge.getSettings(), {});
  setEthanolSelect(s.ethanolPct || 0);
  $('fuel-level').value = s.fuelLevelL != null ? s.fuelLevelL.toFixed(1) : '';
  $('adapter-names').value = s.adapterAuto ? '' : (s.adapterNames || '');
  $('adapter-names').placeholder = s.profileAdapterNames || 'OBDII';
  $('extra-triggers').value = s.extraTriggers || '';
  $('idle-timeout').value = String(s.idleTimeoutMin != null ? s.idleTimeoutMin : 15);
  $('alert-voice').value = s.alertVoice || 'all';
  $('resume-window').value = String(s.resumeWindowMin != null ? s.resumeWindowMin : 60);
  $('odometer').value = s.odometerKm != null ? String(Math.round(s.odometerKm)) : '';
  renderReadiness();
  $('bt-result').textContent = '';
  loadBluetooth(s);
  loadCanCard(s);
  $('fuel-form').style.display = meta.fuel ? '' : 'none';
  $('ethanol').parentElement.style.display = meta.fuel && meta.fuel.flex ? '' : 'none';
  // Teor de etanol da gasolina comum: só com os dados da mistura no perfil
  const gasE = meta.fuel ? meta.fuel.gasolineEthanolPct : null;
  $('gasoline-ethanol-box').hidden = gasE == null;
  $('gasoline-ethanol-note').hidden = gasE == null;
  $('gasoline-ethanol').placeholder = gasE != null ? String(gasE) : '';
  $('gasoline-ethanol').value = s.gasolineEthanolPct != null ? String(Math.round(s.gasolineEthanolPct)) : '';
  renderPermissions(parse(bridge.getPermissions(), {}));
  renderDiagnostics();
  loadDashboardSettings();
  loadSpeedSuggestion();
  loadAlarms();
  loadTimers();
  loadSensorCal();
}

/* ---------------------------------------------------------------- Sugestão, alarmes e tempos */
let speedSuggestionPct = null;
async function loadSpeedSuggestion() {
  const s = parse(await nativeAsync((id) => bridge.getSpeedSuggestion(id)), {});
  speedSuggestionPct = s.pct != null ? s.pct : null;
  $('dash-suggestion').hidden = speedSuggestionPct == null;
  if (speedSuggestionPct != null) {
    $('dash-suggestion-text').textContent = `根据 GPS，在已记录的稳定路段中：${signedPct(speedSuggestionPct)}（${fmt(s.samples)} 个读数）。`;
  }
}
$('dash-suggestion-use').addEventListener('click', () => {
  $('dash-correction').value = String(speedSuggestionPct);
  $('dash-result').textContent = '点击“保存”以应用。';
  toast('已选用建议值。点击“保存”以应用。');
});

function loadAlarms() {
  const sel = $('alarm-output');
  const current = sel.value;
  sel.replaceChildren();
  (meta.outputs || []).forEach((o) => {
    const opt = document.createElement('option');
    opt.value = o.id;
    opt.textContent = o.unit ? `${o.name} (${o.unit})` : o.name;
    sel.appendChild(opt);
  });
  if (current) sel.value = current;
  const box = $('alarm-list');
  box.replaceChildren();
  parse(bridge.getUserAlarms(), []).forEach((a) => {
    const row = document.createElement('div');
    row.className = 'item';
    const text = document.createElement('span');
    text.textContent = `${a.name} ${a.above ? '高于' : '低于'} ${fmt(a.value, Number.isInteger(a.value) ? 0 : 1)} ${a.unit}${a.critical ? ' · 严重' : ''}`;
    const del = document.createElement('button');
    del.className = 'btn btn-small btn-danger-outline';
    del.textContent = '删除';
    del.addEventListener('click', () => { okOrToast(bridge.deleteUserAlarm(a.id), '警报已删除。'); loadAlarms(); });
    row.append(text, del);
    box.appendChild(row);
  });
}
$('alarm-add').addEventListener('click', () => {
  const raw = $('alarm-value').value;
  const res = bridge.addUserAlarm($('alarm-output').value, $('alarm-above').value === '1', raw === '' ? NaN : Number(raw), $('alarm-critical').checked);
  $('alarm-result').textContent = res === 'ok' ? '已添加。' : res;
  okOrToast(res, '警报已添加。将在下次采集起生效。');
  $('alarm-result').style.color = res === 'ok' ? '' : 'var(--danger, #e5484d)';
  if (res === 'ok') { $('alarm-value').value = ''; loadAlarms(); }
});

/** Mostra se a captura em andamento carregou os alarmes e quais estão disparados agora. */
let lastAlarmStatus = '';
function renderAlarmStatus(s) {
  let text = '';
  if (s && s.running && s.userAlarmsLoaded != null) {
    const firing = (s.alerts || []).filter((a) => String(a.id).startsWith('user_')).length;
    text = `本次采集：已加载 ${s.userAlarmsLoaded} 条警报` +
      (firing ? `，当前有 ${firing} 条触发中。` : '。');
  }
  if (text === lastAlarmStatus) return;
  lastAlarmStatus = text;
  $('alarm-status').textContent = text;
}

/** Faixa de uma corrida medida ("0-100" → "0 a 100 km/h"); a mesma no Resumo da viagem e no painel web. */
function runLabel(band) { return `${String(band).replace('-', ' 至 ')} km/h`; }

function loadTimers() {
  const box = $('timer-list');
  box.replaceChildren();
  parse(bridge.getTimedRuns(), []).forEach((r) => {
    const row = document.createElement('div');
    row.className = 'kv';
    const band = document.createElement('span');
    band.textContent = runLabel(r.band);
    const time = document.createElement('span');
    // Frenagem: tempo e distância até parar
    const m = (v) => (v != null ? ` (${fmt(v)} m)` : '');
    time.textContent = r.best != null ? `最佳 ${fmt(r.best, 1)} s${m(r.bestM)} · 上次 ${fmt(r.last, 1)} s${m(r.lastM)}` : '无测量数据';
    row.append(band, time);
    box.appendChild(row);
  });
}
holdToConfirm($('timer-clear'), () => { okOrToast(bridge.clearTimedRuns(), '计时已清零。'); loadTimers(); });

/* ---------------------------------------------------------------- Mostradores */
/* Listas em vez de texto livre: a escala sempre termina numa marca do mostrador. */
const dashOptions = (id, values, label, current) => {
  const sel = $(id);
  sel.replaceChildren();
  values.forEach((v) => {
    const o = document.createElement('option');
    o.value = String(v);
    o.textContent = label(v);
    o.selected = v === current;
    sel.appendChild(o);
  });
};
const dashRange = (from, to, step) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);
const signedPct = (v) => (v > 0 ? '+' : '') + String(v).replace('.', ',') + '%';

function loadDashboardSettings() {
  const d = parse(bridge.getDashboardSettings(), {});
  if (d.rpmMax == null) return;
  const speedTop = Math.ceil(d.speedMax / 20) * 20;
  const rpmTop = Math.ceil(d.rpmMax / 1000) * 1000;
  const speeds = dashRange(100, 300, 20);
  const rpms = dashRange(3000, 20000, 1000);
  const corrections = dashRange(-10, 15, 0.5);
  dashOptions('dash-speed-max', speeds.includes(speedTop) ? speeds : [speedTop, ...speeds], (v) => v + ' km/h', speedTop);
  dashOptions('dash-rpm-max', rpms.includes(rpmTop) ? rpms : [rpmTop, ...rpms], (v) => v.toLocaleString('pt-BR') + ' RPM', rpmTop);
  dashOptions('dash-correction', corrections, (v) => (v === 0 ? '无修正' : signedPct(v)), d.speedCorrectionPct);
  $('dash-redline').value = String(d.rpmRedline);
}

function dashboardChanged(res, message) {
  $('dash-result').textContent = res === 'ok' ? message : res;
  okOrToast(res, message === '已保存。' ? '仪表设置已保存。' : message);
  $('dash-result').style.color = res === 'ok' ? '' : 'var(--danger, #e5484d)';
  if (res !== 'ok') return;
  meta = parse(bridge.getProfileMeta(), meta);
  setupGauge();
  Dash.setMeta(meta);
  loadDashboardSettings();
}

$('dash-save').addEventListener('click', () => {
  const redline = $('dash-redline').value === '' ? NaN : Number($('dash-redline').value);
  dashboardChanged(bridge.setDashboardSettings(Number($('dash-rpm-max').value), redline, Number($('dash-speed-max').value), Number($('dash-correction').value)), '已保存。');
});
$('dash-reset').addEventListener('click', () => dashboardChanged(bridge.resetDashboardSettings(), '已恢复为配置档案的默认值。'));

/* ---------------------------------------------------------------- Calibração dos sensores */
let sensorCal = null;
let sensorCalAt = 0;
const scRows = {};
const degSigned = (v, d = 1) => (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v), d) + '°';
const dpsSigned = (v) => (v > 0.05 ? '+' : v < -0.05 ? '−' : '') + fmt(Math.abs(v) < 0.05 ? 0 : Math.abs(v), 1);

/** Uma linha "nome: valor"; criada uma vez e depois só o texto muda. */
function scRow(key, name) {
  if (scRows[key]) return scRows[key];
  const row = document.createElement('div');
  row.className = 'sc-row';
  const n = document.createElement('span');
  n.textContent = name;
  const v = document.createElement('b');
  row.append(n, v);
  $('sc-values').appendChild(row);
  scRows[key] = v;
  return v;
}
const scSet = (key, name, text) => { const el = scRow(key, name); if (el.textContent !== text) el.textContent = text; };

function loadSensorCal() {
  sensorCal = parse(bridge.getSensorCalibration(), null);
  sensorCalAt = Date.now();
  if (!sensorCal) return;
  const t = sensorCal.trims || {};
  const lim = sensorCal.limits || { tiltDeg: 15, headingDeg: 45 };
  dashOptions('sc-pitch', dashRange(-lim.tiltDeg, lim.tiltDeg, 0.5), (v) => (v === 0 ? '不调整' : degSigned(v)), Math.round((t.pitchDeg || 0) * 2) / 2);
  dashOptions('sc-roll', dashRange(-lim.tiltDeg, lim.tiltDeg, 0.5), (v) => (v === 0 ? '不调整' : degSigned(v)), Math.round((t.rollDeg || 0) * 2) / 2);
  dashOptions('sc-heading', dashRange(-lim.headingDeg, lim.headingDeg, 1), (v) => (v === 0 ? '不调整' : degSigned(v, 0)), Math.round(t.headingDeg || 0));
  renderSensorCal(lastState);
}

/** Valores ao vivo (desvio do giroscópio, celular, bússola) vêm do estado; os guardados, a cada 5 s durante a captura. */
function renderSensorCal(s) {
  if (!sensorCal) return;
  if (s && s.running && Date.now() - sensorCalAt > 5000) { sensorCal = parse(bridge.getSensorCalibration(), sensorCal); sensorCalAt = Date.now(); }
  const d = (s && s.derived) || {};
  scSet('gyro', '陀螺仪零偏', d.gyroBiasX != null
    ? `X ${dpsSigned(d.gyroBiasX)} · Y ${dpsSigned(d.gyroBiasY)} · Z ${dpsSigned(d.gyroBiasZ)} °/s`
    : '每次采集开始时静止测量');
  const m = sensorCal.imu;
  const off = (deg) => (deg >= 1 ? `（偏离 ${fmt(deg, 0)}°）` : '');
  scSet('up', '模块上方', m ? `轴 ${m.upAxis}${off(m.upOffDeg)}${m.upLocked ? ' · 已手动归零' : ''}` : '尚未学习（请停车）');
  scSet('fwd', '模块前方', m && m.forwardAxis
    ? `轴 ${m.forwardAxis}${off(m.forwardOffDeg)}${m.forwardLocked ? ' · 已手动校准' : ''}`
    : '尚未学习（请直线行驶并制动）');
  const c = sensorCal.compass;
  const pct = d.compassPct != null ? d.compassPct : c ? c.pct : null;
  const ready = d.compassPct != null ? !!d.compassReady : !!(c && c.ready);
  scSet('mag', 'ESP32 指南针', pct == null || pct === 0 ? '未校准（将在带 GPS 行驶中学习）' : ready ? `已就绪 · 已完成 ${pct}%` : `学习中 · 已完成 ${pct}%`);
  scSet('phone', '支架上的手机', d.phoneMountDeg != null
    ? `相对车头方向 ${fmt(d.phoneMountDeg, 0)}°`
    : (s && s.running ? '学习中（请开启 GPS 直线行驶）' : '每次采集时学习'));
  const sp = sensorCal.speed;
  scSet('speed', '车速系数（GPS）', d.speedFactor != null
    ? `${fmt(d.speedFactor, 3)} · 已核对 ${fmt(d.speedFactorKm, 0)} km`
    : sp && sp.factor != null ? `${fmt(sp.factor, 3)} · 已核对 ${fmt(sp.km, 0)} km`
      : `学习中 · ${fmt((d.speedFactorKm || (sp && sp.km) || 0), 1)} / 5 km（GPS 下高于 30 km/h 的直线路段）`);
  // Bateria pelo ESP32: a leitura de agora (já com o ajuste) e a calibração do multímetro, se houver
  const bv = s && s.readings && typeof s.readings.esp_batt_v === 'number' ? s.readings.esp_batt_v : null;
  const bc = sensorCal.battery;
  scSet('batt', 'ESP32 电池读数', (bv != null ? `当前 ${fmt(bv, 2)} V` : '当前无读数（需要采集和分压电路）')
    + (bc ? ` · 修正 ×${fmt(bc.factor, 3)}（${batOrigem(bc)}）` : ' · 未修正'));
  $('bat-fator-atual').textContent = bc
    ? `当前系数：×${fmt(bc.factor, 3)}，${batOrigem(bc)}。`
    : '当前系数：×1,000（未修正：采用 ESP32 原始读数）。';
  const pm = sensorCal.phoneImu;
  scSet('phoneImu', '手机运动（备用）', pm
    ? `上方轴 ${pm.upAxis}` + (pm.forwardAxis ? `，前方轴 ${pm.forwardAxis}` : '（前方尚未学习）')
    : '尚未学习（ESP32 失效时使用）');
  const t = sensorCal.trims || {};
  const parts = [];
  if (t.pitchDeg) parts.push('俯仰 ' + degSigned(t.pitchDeg));
  if (t.rollDeg) parts.push('横滚 ' + degSigned(t.rollDeg));
  if (t.headingDeg) parts.push('航向 ' + degSigned(t.headingDeg, 0));
  scSet('trim', '当前调整', parts.length ? parts.join(' · ') : '无');
}

// De onde veio o fator da bateria: medido com o multímetro ou digitado à mão (multímetro 0)
function batOrigem(bc) {
  const dia = new Date(bc.at).toLocaleDateString('pt-BR');
  return bc.multimeterV > 0 ? `万用表测得 ${fmt(bc.multimeterV, 2)} V（${dia}）` : `手动输入（${dia}）`;
}

function sensorCalDone(res, message) {
  $('sc-result').textContent = res === 'ok' ? message : res;
  $('sc-result').style.color = res === 'ok' ? '' : 'var(--danger, #e5484d)';
  okOrToast(res, message);
  if (res === 'ok') loadSensorCal();
}
$('sc-save').addEventListener('click', () => sensorCalDone(
  bridge.setSensorTrims(Number($('sc-pitch').value), Number($('sc-roll').value), Number($('sc-heading').value)), '微调已保存。'));
holdToConfirm($('sc-zero'), () => sensorCalDone(bridge.setSensorTrims(0, 0, 0), '微调已清零。'));
holdToConfirm($('bat-calibrar'), () => {
  const v = parseFloat(String($('bat-multimetro').value).replace(',', '.'));
  sensorCalDone(bridge.calibrateBattery(Number.isFinite(v) ? v : 0), '蓄电池已校准：ESP32 读数已修正。');
});
$('bat-aplicar').addEventListener('click', () => {
  const f = parseFloat(String($('bat-fator').value).replace(',', '.'));
  if (!Number.isFinite(f)) { sensorCalDone('请输入系数，例如 1,00。', ''); return; }
  if (Math.abs(f - 1) < 0.0005) { sensorCalDone(bridge.clearBatteryCalibration(), '系数 ×1,00：采用 ESP32 原始读数。'); return; }
  sensorCalDone(bridge.applyBatteryFactor(f, 0, 0), `系数 ×${fmt(f, 3)} 已应用于 ESP32 电池读数。`);
});
holdToConfirm($('bat-zerar'), () => sensorCalDone(bridge.clearBatteryCalibration(), '系数 ×1,00：采用 ESP32 原始读数。'));
$('sc-help-open').addEventListener('click', () => { $('sc-help').hidden = false; });
$('sc-help-close').addEventListener('click', () => { $('sc-help').hidden = true; });
holdToConfirm($('sc-forget-imu'), () => sensorCalDone(bridge.forgetSensorCalibration('imu'),
  '已忘记水平和前方校准。应用将重新学习：请停车几秒，然后直线行驶、加速并制动。如需手动重做，可在“动态”标签页执行“水平归零”和“校准前方”。'));
holdToConfirm($('sc-forget-compass'), () => sensorCalDone(bridge.forgetSensorCalibration('compass'),
  '指南针已归零。它会在带 GPS 行驶、各方向转弯时重新学习。'));
holdToConfirm($('sc-forget-speed'), () => sensorCalDone(bridge.forgetSensorCalibration('speed'),
  '车速系数将重新学习。在重新核对 5 km 之前（GPS 下高于 30 km/h 的直线路段），使用配置档案中的系数；修正建议也会重新开始。'));
holdToConfirm($('sc-forget-phone'), () => sensorCalDone(bridge.forgetSensorCalibration('phone'), '手机会在带 GPS 直线行驶时重新学习。'));

/* ---------------------------------------------------------------- Sobre */
const appInfo = parse(bridge.getAppInfo(), {});
const appVersion = appInfo.versionName ? `版本 ${appInfo.versionName}（build ${appInfo.versionCode}${appInfo.buildType === 'release' ? '' : '，' + appInfo.buildType}）` : '';
$('about-version').textContent = appVersion;
$('about-version-full').textContent = appVersion;
$('about-open').addEventListener('click', () => { $('about-panel').hidden = false; });
$('about-close').addEventListener('click', () => { $('about-panel').hidden = true; });

/* ---------------------------------------------------------------- Diagnóstico */
const mb = (bytes) => fmt(bytes / 1048576, bytes < 10485760 ? 1 : 0) + ' MB';

let diagFiles = [];

function renderDiagnostics() {
  const d = parse(bridge.getDiagnostics(), { enabled: false, files: [] });
  $('diag-enabled').checked = !!d.enabled;
  $('script-entry').hidden = !d.enabled;
  const box = $('diag-files');
  box.innerHTML = html`${d.files.length ? '' : emptyState('file', '尚无录制文件', '首次采集后，诊断录制文件会显示在这里。')}`;
  diagFiles = d.files;
  // Exportar tudo vale com qualquer gravação; apagar todas, só se houver alguma parada.
  $('diag-clear-row').hidden = !d.files.length;
  $('diag-clear').hidden = !d.files.some((f) => !f.active);
  // Rede CAN em formatos abertos (candump e DBC): só para perfis com sinais da escuta CAN.
  $('diag-can-row').hidden = !(d.canSignals > 0);
  d.files.forEach((f) => {
    const el = document.createElement('div');
    el.className = 'item';
    const label = document.createElement('b');
    label.textContent = f.name;
    el.appendChild(label);
    const info = document.createElement('div');
    info.className = 'kv';
    info.innerHTML = html`<span>${mb(f.size)}</span><span>${dt(f.modified)}</span>${f.active ? html`<span class="rec">● 录制中</span>` : ''}`;
    el.appendChild(info);
    const actions = document.createElement('div');
    actions.className = 'actions';
    actions.innerHTML = html`<button class="btn btn-small" data-diag-export>导出（.gz）</button>${
      d.canSignals > 0 && f.name.endsWith('.jsonl') ? html`<button class="btn btn-small" data-diag-candump>导出 CAN 网络（.log）</button>` : ''}${
      f.active ? '' : html`<button class="btn btn-small btn-danger-outline" data-diag-delete>删除</button>`}`;
    actions.querySelectorAll('button').forEach((b) => { b.dataset.name = f.name; });
    el.appendChild(actions);
    box.appendChild(el);
  });
}

$('diag-export-all').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  btn.textContent = '正在生成…';
  const res = await nativeAsync((id) => bridge.exportAllDiagnostics(id)).catch((err) => err.message);
  btn.disabled = false;
  btn.textContent = '全部导出（.zip）';
  if (res !== 'ok') alert(res);
});
$('diag-clear').addEventListener('click', () => {
  const gone = diagFiles.filter((f) => !f.active);
  if (!gone.length) return;
  const size = mb(gone.reduce((sum, f) => sum + f.size, 0));
  const keep = diagFiles.length - gone.length ? '\n\n正在进行的录制将被保留。' : '';
  if (!confirm(`删除${gone.length === 1 ? '这份' : `这 ${gone.length} 份`}诊断录制（${size}）？此操作无法撤销。${keep}`)) return;
  const r = parse(bridge.deleteAllDiagnostics(), { error: '错误' });
  if (r.error) { alert(r.error); renderDiagnostics(); return; }
  let text = r.deleted === 1 ? `已删除 1 份录制（${mb(r.bytes)}）。` : `已删除 ${r.deleted} 份录制（${mb(r.bytes)}）。`;
  if (r.kept) text += r.kept === 1 ? ' 保留了 1 份使用中的录制。' : ` 保留了 ${r.kept} 份使用中的录制。`;
  toast(text);
  renderDiagnostics();
});
$('diag-enabled').addEventListener('change', (e) => { bridge.setDiagnosticRecording(e.target.checked); $('script-entry').hidden = !e.target.checked; });
$('diag-export-dbc').addEventListener('click', () => {
  const res = bridge.exportCanDbc();
  if (res !== 'ok') alert(res);
});
$('diag-files').addEventListener('click', async (e) => {
  const dump = e.target.closest('[data-diag-candump]');
  if (dump) {
    dump.disabled = true;
    dump.textContent = '正在生成…';
    const res = await nativeAsync((id) => bridge.exportCandump(id, dump.dataset.name)).catch((err) => err.message);
    dump.disabled = false;
    dump.textContent = '导出 CAN 网络（.log）';
    if (res !== 'ok') alert(res);
    return;
  }
  const exp = e.target.closest('[data-diag-export]');
  const del = e.target.closest('[data-diag-delete]');
  if (exp) {
    const res = bridge.exportDiagnostic(exp.dataset.name);
    if (res !== 'ok') alert(res);
  } else if (del && confirm('删除 ' + del.dataset.name + '？')) {
    const res = bridge.deleteDiagnostic(del.dataset.name);
    if (res !== 'ok') alert(res);
    renderDiagnostics();
  }
});

/* ---------------------------------------------------------------- Zona de privacidade */
/* Mesmo ajuste do painel (Meus Dados): dentro das zonas, o que sai do celular vai sem a posição. */
let privacy = { zones: [], max: 3, here: null };

function privacyMessage(text, isError) {
  $('privacy-result').textContent = text;
  $('privacy-result').style.color = isError ? 'var(--danger, #e5484d)' : '';
}

function loadPrivacyZones() {
  privacy = parse(bridge.getPrivacyZones(), { zones: [], max: 3, here: null });
  const box = $('privacy-list');
  box.replaceChildren();
  privacy.zones.forEach((z, i) => {
    const row = document.createElement('div');
    row.className = 'item';
    const text = document.createElement('span');
    const name = document.createElement('b');
    name.textContent = z.name;
    const nums = document.createElement('span');
    nums.textContent = ` ${fmt(z.lat, 5)}, ${fmt(z.lon, 5)} · 半径 ${fmt(z.radiusM)} m`;
    markNums(nums);
    text.append(name, nums);
    const del = document.createElement('button');
    del.className = 'btn btn-small btn-danger-outline';
    del.textContent = '移除';
    del.addEventListener('click', () => {
      if (!confirm(`移除此隐私区域“${z.name}”？该地点的行驶轨迹将恢复输出。`)) return;
      savePrivacyZones(privacy.zones.filter((_, j) => j !== i), '隐私区域已更新。');
    });
    row.append(text, del);
    box.appendChild(row);
  });
  $('privacy-form').hidden = privacy.zones.length >= privacy.max;
  if (privacy.zones.length >= privacy.max) privacyMessage('最多 3 个区域。请移除一个后再添加。', false);
}

function savePrivacyZones(zones, okText) {
  const res = bridge.setPrivacyZones(JSON.stringify(zones));
  privacyMessage(res === 'ok' ? okText : res, res !== 'ok');
  okOrToast(res, okText);
  loadPrivacyZones();
  return res === 'ok';
}

/** "-10.12345, -20.12345" (como os mapas copiam) → { lat, lon }, ou null. */
function parseCenter(text) {
  const m = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(String(text || ''));
  if (!m) return null;
  const lat = Number(m[1]);
  const lon = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

$('privacy-here').addEventListener('click', () => {
  loadPrivacyZones();
  if (!privacy.here) { privacyMessage('当前无 GPS 位置。请开启定位后开始采集，或手动输入中心坐标。', true); return; }
  $('privacy-center').value = `${privacy.here.lat.toFixed(5)}, ${privacy.here.lon.toFixed(5)}`;
  privacyMessage('已将当前位置填入中心。请输入名称并点击“添加区域”。', false);
});
$('privacy-add').addEventListener('click', () => {
  const center = parseCenter($('privacy-center').value);
  if (!center) { privacyMessage('请以逗号分隔的纬度和经度填写中心，小数使用点号（例如：-10.12345, -20.12345）。', true); return; }
  const name = $('privacy-name').value.trim();
  if (!name) { privacyMessage('请为该区域命名。', true); return; }
  const zone = { name, lat: center.lat, lon: center.lon, radiusM: Number($('privacy-radius').value) };
  if (savePrivacyZones(privacy.zones.concat([zone]), '隐私区域已更新。')) {
    $('privacy-name').value = '';
    $('privacy-center').value = '';
  }
});
loadPrivacyZones();
