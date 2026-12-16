'use strict';
/* Pronto para viajar e Bluetooth. Os arquivos app-*.js compartilham o escopo global e são carregados em ordem (index.html). */
/* ---------------------------------------------------------------- Pronto para viajar */
const READY_ACTIONS = {
  bluetooth: () => bridge.requestPermissions(), location: () => bridge.requestPermissions(),
  notifications: () => bridge.openNotificationSettings(), bgLocation: () => bridge.requestBackgroundLocation(),
  battery: () => bridge.openAppSettings(),
  adapter: () => showInSettings($('adapter-select')),
  trigger: () => showInSettings($('trigger-list')),
};

function renderReadiness() {
  const items = parse(bridge.getReadiness(), []);
  const box = $('readiness');
  box.replaceChildren();
  items.forEach((it) => {
    const row = document.createElement('div');
    row.className = 'ready-item';
    row.dataset.ok = String(!!it.ok);
    const mark = document.createElement('span');
    mark.className = 'st st-' + (it.ok ? 'ok' : 'warn');
    mark.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.textContent = it.label;
    row.append(mark, label);
    if (!it.ok && READY_ACTIONS[it.id]) {
      const b = document.createElement('button');
      b.className = 'btn btn-small';
      b.textContent = '修复';
      b.addEventListener('click', READY_ACTIONS[it.id]);
      row.appendChild(b);
    } else {
      row.appendChild(document.createElement('span'));
    }
    const hint = document.createElement('span');
    hint.className = 'hint';
    hint.textContent = it.hint || '';
    row.appendChild(hint);
    box.appendChild(row);
  });
  const missing = items.filter((it) => !it.ok && it.id !== 'trigger').length;
  const pill = $('ready-summary');
  pill.textContent = missing ? `${missing} 项待处理` : '全部就绪';
  pill.className = 'pill ' + (missing ? 'pill-warn' : 'pill-ok');
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && $('tab-settings').classList.contains('active')) renderReadiness();
});
$('idle-timeout').addEventListener('change', (e) => { bridge.setIdleTimeoutMin(Number(e.target.value)); toast('闲置自动结束设置已保存。'); });
$('resume-window').addEventListener('change', (e) => { bridge.setResumeWindowMin(Number(e.target.value)); toast('行程续接设置已保存。'); });
$('save-odometer').addEventListener('click', () => {
  const v = parseFloat(String($('odometer').value).replace(',', '.'));
  bridge.setOdometerKm(Number.isFinite(v) ? v : 0);
  $('odometer-result').textContent = Number.isFinite(v) && v > 0
    ? `已保存：总计将跟随里程表读数（${fmt(v)} km）。`
    : '已移除：总计将仅累计已记录行程的里程。';
  toast(Number.isFinite(v) && v > 0 ? `里程表已保存：${fmt(v)} km。` : '里程表设置已移除。');
});

/* ---------------------------------------------------------------- Bluetooth pareado */
const csvList = (v) => String(v || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean);
const sameDevice = (entry, d) => entry.toLowerCase() === d.address.toLowerCase() || (d.name && entry.toLowerCase() === d.name.toLowerCase());
let bonded = [];
/** Adaptadores BLE da última busca; ficam na lista como "ble:<MAC>" (não precisam de pareamento). */
let bleFound = [];
const BLE_PREFIX = 'ble:';
const isBle = (v) => String(v || '').toLowerCase().startsWith(BLE_PREFIX);

function loadBluetooth(s) {
  const data = parse(bridge.getBondedDevices(), { permission: false, devices: [] });
  bonded = data.devices || [];
  const sel = $('adapter-select');
  sel.replaceChildren();
  const auto = document.createElement('option');
  auto.value = '';
  auto.textContent = `自动（${(s && s.profileAdapterNames) || '配置档案中的名称'}）`;
  sel.appendChild(auto);
  bonded.forEach((d) => {
    const o = document.createElement('option');
    o.value = d.address;
    o.textContent = `${d.name || '未命名'} — ${d.address}`;
    sel.appendChild(o);
  });
  bleFound.forEach((d) => {
    const o = document.createElement('option');
    o.value = BLE_PREFIX + d.address;
    o.textContent = `${d.name} — ${d.address} (BLE)`;
    sel.appendChild(o);
  });
  const current = csvList($('adapter-names').value);
  const match = current.length === 1 ? bonded.find((d) => sameDevice(current[0], d)) : null;
  const bleCurrent = current.length === 1 && isBle(current[0]) ? current[0] : null;
  if (match) sel.value = match.address;
  else if (bleCurrent) {
    let o = [...sel.options].find((x) => x.value.toLowerCase() === bleCurrent.toLowerCase());
    if (!o) {
      o = document.createElement('option');
      o.value = bleCurrent;
      o.textContent = `BLE 适配器 — ${bleCurrent.slice(BLE_PREFIX.length)}`;
      sel.appendChild(o);
    }
    sel.value = o.value;
  } else if (current.length) {
    const o = document.createElement('option');
    o.value = '__manual';
    o.textContent = `手动输入：${current.join(', ')}`;
    sel.appendChild(o);
    sel.value = '__manual';
  }
  sel.disabled = !data.permission;
  if (!data.permission) {
    auto.textContent = '请在“权限”中允许蓝牙以列出已配对设备';
  }
  renderTriggers();
}

/** Gatilhos: caixas para os pareados (exceto o adaptador); o campo de texto guarda o resto. */
function renderTriggers() {
  const box = $('trigger-list');
  box.replaceChildren();
  const adapter = $('adapter-select').value;
  const entries = csvList($('extra-triggers').value);
  bonded.filter((d) => d.address !== adapter).forEach((d) => {
    const label = document.createElement('label');
    label.className = 'check';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.id = 'trigger-' + d.address.replace(/:/g, '');
    input.checked = entries.some((e) => sameDevice(e, d));
    input.addEventListener('change', () => toggleTrigger(d, input.checked));
    const text = document.createElement('span');
    text.textContent = (d.name || '未命名') + ' ';
    const mac = document.createElement('span');
    mac.className = 'mac';
    mac.textContent = d.address;
    text.appendChild(mac);
    label.append(input, text);
    box.appendChild(label);
  });
}

function toggleTrigger(d, on) {
  const rest = csvList($('extra-triggers').value).filter((e) => !sameDevice(e, d));
  if (on) rest.push(d.address);
  $('extra-triggers').value = rest.join(', ');
}

$('adapter-select').addEventListener('change', (e) => {
  const v = e.target.value;
  if (v === '__manual') return;
  $('adapter-names').value = v; // vazio = automático
  // O adaptador não pode ser também gatilho de si mesmo na lista
  const d = bonded.find((x) => x.address === v);
  if (d) toggleTrigger(d, false);
  renderTriggers();
});
$('refresh-bt').addEventListener('click', () => loadBluetooth(parse(bridge.getSettings(), {})));
$('scan-ble').addEventListener('click', async () => {
  const btn = $('scan-ble');
  btn.disabled = true;
  $('bt-result').textContent = '正在搜索附近的 BLE 适配器（8 s）…';
  try {
    const r = parse(await nativeAsync((id) => bridge.scanBleAdapters(id)), { devices: [] });
    bleFound = r.devices || [];
    loadBluetooth(parse(bridge.getSettings(), {}));
    $('bt-result').textContent = bleFound.length
      ? `找到 ${bleFound.length} 台 BLE 设备。请在列表中选择适配器并保存。`
      : '附近未找到 BLE 设备。请打开点火开关，将手机靠近适配器后重试。';
  } catch (e) {
    $('bt-result').textContent = e.message || '未能搜索 BLE 适配器。';
  } finally {
    btn.disabled = false;
  }
});
$('save-bt').addEventListener('click', () => {
  bridge.setAdapterNames($('adapter-names').value);
  bridge.setExtraTriggers($('extra-triggers').value);
  $('bt-result').textContent = '已保存。将在下次采集起生效。';
  toast('蓝牙设置已保存。将在下次采集起生效。');
});

/* ---------------------------------------------------------------- Escuta CAN (ESP32) */
function loadCanCard(s) {
  $('can-card').hidden = !(s && s.canSignals > 0);
  if ($('can-card').hidden) return;
  const sel = $('can-adapter');
  const current = s.canAdapterNames || '';
  sel.replaceChildren();
  const none = document.createElement('option');
  none.value = '';
  none.textContent = '不使用 CAN 监听';
  sel.appendChild(none);
  bonded.forEach((d) => {
    const o = document.createElement('option');
    o.value = d.address;
    o.textContent = `${d.name || '未命名'} — ${d.address}`;
    sel.appendChild(o);
  });
  const match = bonded.find((d) => sameDevice(current, d));
  if (match) sel.value = match.address;
  else if (current) {
    const o = document.createElement('option');
    o.value = current;
    o.textContent = `手动输入：${current}`;
    sel.appendChild(o);
    sel.value = current;
  }
  if (lastState && lastState.running && lastState.canStatus) $('can-result').textContent = '本次采集：' + lastState.canStatus + '。';
  // Firmware do ESP32 (app-firmware.js, carregado depois deste arquivo)
  if (typeof renderFirmwareCard === 'function') renderFirmwareCard();
  // Senha do Bluetooth da escuta (app-senha.js)
  if (typeof renderSenhaCard === 'function') renderSenhaCard();
}

$('can-save').addEventListener('click', () => {
  if ($('can-adapter').value === $('adapter-select').value && $('can-adapter').value) {
    toast('监听适配器不能与 ELM327 适配器相同。', true);
    return;
  }
  okOrToast(bridge.setCanAdapter($('can-adapter').value), $('can-adapter').value ? 'CAN 监听已保存。将在下次采集起生效。' : 'CAN 监听已关闭。');
});

$('can-test').addEventListener('click', async () => {
  const btn = $('can-test');
  btn.disabled = true;
  btn.textContent = '正在监听…';
  const box = $('can-result');
  box.textContent = '正在连接适配器并监听网络 15 s（请保持点火开关打开）…';
  const r = parse(await nativeAsync((id) => bridge.testCanListen(id, 15)).catch((e) => JSON.stringify({ ok: false, error: e.message })), { ok: false });
  btn.disabled = false;
  btn.textContent = '测试（15 s）';
  box.replaceChildren();
  if (!r.ok) { box.textContent = r.error || '测试失败。'; toast(r.error || '测试失败。', true); return; }
  const head = document.createElement('p');
  head.textContent = `已接收 ${fmt(r.frames)} 帧。`;
  box.appendChild(head);
  (r.values || []).forEach((v) => {
    const row = document.createElement('div');
    row.className = 'kv';
    const name = document.createElement('span');
    name.textContent = v.name;
    const val = document.createElement('b');
    val.textContent = v.value == null ? '无读数' : `${fmt(v.value, v.decimals)} ${v.unit}`;
    row.append(name, val);
    box.appendChild(row);
  });
  toast('CAN 监听测试完成。');
});
