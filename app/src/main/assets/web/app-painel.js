'use strict';
/* Painel de instrumentos, conta-giros, sensores e atualização em tempo real (Detalhes). Os arquivos app-*.js compartilham o escopo global e são carregados em ordem (index.html). */
/* ---------------------------------------------------------------- Painel de instrumentos (dash.js) */
const landscape = window.matchMedia('(orientation: landscape)');
let dashMode = '';

/** Paisagem com o Painel aberto → tela cheia; Painel aberto durante a captura → tela sempre ligada. */
/** Tela do celular à noite (Ajustes → Painel e alertas → Aparência): 0 = brilho do sistema; senão, a porcentagem. */
const NIGHT_SCREEN_KEY = 'dash.nightScreen';
function nightScreen() {
  try { return [30, 15, 5].includes(Number(localStorage.getItem(NIGHT_SCREEN_KEY))) ? Number(localStorage.getItem(NIGHT_SCREEN_KEY)) : 0; } catch (e) { return 0; }
}
let screenDim = null;
function updateDashMode() {
  const onDash = $('tab-dash').classList.contains('active');
  // À noite, com o Painel aberto, a tela baixa para o brilho escolhido; fora disso, volta ao do sistema.
  const dim = onDash && window.Dash && Dash.scheme === 'night' ? nightScreen() : 0;
  if (dim !== screenDim) { screenDim = dim; bridge.setScreenBrightness(dim ? dim / 100 : -1); }
  const full = onDash && landscape.matches;
  // O roteiro de captura também mantém a tela ligada: os passos são conduzidos por ela.
  const keepOn = (onDash && !!(lastState && lastState.running)) || window.scriptPanelOpen === true;
  $('tab-dash').parentElement.classList.toggle('dash-active', onDash);
  document.body.classList.toggle('dash-fullscreen', full);
  const key = full + '/' + keepOn;
  if (key !== dashMode) { dashMode = key; bridge.setDashMode(full, keepOn); }
}
(landscape.addEventListener ? landscape.addEventListener.bind(landscape, 'change') : landscape.addListener.bind(landscape))(updateDashMode);

/* ---------------------------------------------------------------- Conta-giros SVG */
const ARC = { cx: 100, cy: 95, r: 70, start: 160, sweep: 220 };

function arcPath(from, to) {
  const a0 = (ARC.start + ARC.sweep * from) * Math.PI / 180;
  const a1 = (ARC.start + ARC.sweep * to) * Math.PI / 180;
  const p = (a) => `${(ARC.cx + ARC.r * Math.cos(a)).toFixed(2)} ${(ARC.cy + ARC.r * Math.sin(a)).toFixed(2)}`;
  const large = ARC.sweep * (to - from) > 180 ? 1 : 0;
  return `M ${p(a0)} A ${ARC.r} ${ARC.r} 0 ${large} 1 ${p(a1)}`;
}

function setupGauge() {
  const d = meta.dashboard || { rpmMax: 7000, rpmRedline: 6000 };
  $('rpm-track').setAttribute('d', arcPath(0, 1));
  $('rpm-red').setAttribute('d', arcPath(d.rpmRedline / d.rpmMax, 1));
  $('rpm-value').setAttribute('d', arcPath(0, 0.0001));

  const t = meta.thermal;
  const marks = $('thermo-marks');
  marks.replaceChildren();
  if (t) {
    [t.thermostatOpenC, t.fanStage1C, t.fanStage2C, t.criticalC].forEach((c) => {
      const m = document.createElement('div');
      m.className = 'mark';
      m.style.left = thermoPct(c) + '%';
      m.title = c + ' °C';
      marks.appendChild(m);
    });
  }
  $('vehicle').textContent = meta.vehicleName || 'Universal OBD';
  buildSensorGrid();
}

const THERMO_MIN = 40, THERMO_MAX = 120;
const thermoPct = (c) => Math.max(0, Math.min(100, (c - THERMO_MIN) / (THERMO_MAX - THERMO_MIN) * 100));

/* ---------------------------------------------------------------- Sensores (agnóstico) */
function buildSensorGrid() {
  const grid = $('sensor-grid');
  grid.replaceChildren();
  (meta.outputs || []).forEach((o) => {
    const el = document.createElement('div');
    el.className = 'sensor stale';
    el.id = 'sensor-' + o.id;
    el.innerHTML = html`<div class="lane">${String(o.lane).replace('_', ' ')}</div><div class="name"></div><div class="val">--</div>`;
    el.querySelector('.name').textContent = o.name;
    grid.appendChild(el);
  });
  // Perfil sem saídas (ou ainda sem perfil): explica em vez de deixar a aba em branco
  if (!grid.childElementCount) grid.innerHTML = html`${emptyState('pulse', '没有可显示的传感器', '传感器来自车辆配置档案（设置 → 车辆），在采集期间获取数值。')}`;
}

/* ---------------------------------------------------------------- Atualização em tempo real */
const STATUS = {
  IDLE: ['已停止', 'pill'], STOPPED: ['已停止', 'pill'], CONNECTING: ['正在连接', 'pill pill-warn'],
  INITIALIZING: ['正在初始化', 'pill pill-warn'], STREAMING: ['正在采集', 'pill pill-ok'],
  RECONNECTING: ['正在重连', 'pill pill-warn'], ERROR: ['错误', 'pill pill-bad'],
};

/* ---------------------------------------------------------------- Etiqueta CAN e aviso do ESP32 */
const CAN_PILL = {
  connected: ['CAN · 已连接', 'pill pill-ok'],
  connecting: ['CAN · 正在连接', 'pill pill-warn'],
  lost: ['CAN · 无连接', 'pill pill-bad'],
};
/** Tempo para o ESP32 conectar depois de iniciar antes de perguntar se segue só com o OBD. Ele acorda junto
 * com a rede (~2 s) e o app tenta de novo em 5 s e 10 s: 30 s cobre duas tentativas que falharem (14/11: 13,7 s). */
const CAN_WARN_AFTER_MS = 30000;
/** Sem resposta, o aviso fecha sozinho depois deste tempo e a captura segue só com o OBD. */
const CAN_DIALOG_AUTO_S = 15;
/** Só pergunta no começo da captura: depois disso, o ESP32 cair é o fim natural da viagem (carro desligado). */
const CAN_WARN_WINDOW_MS = 60000;
let canWarnedFor = null;
/** Captura em que o ESP32 já conectou: se cair depois, não pergunta. */
let canSeenFor = null;
/** Quando esta tela viu a captura começar (a viagem pode ser retomada, com início antigo). */
let runningSince = null;

/** Etiqueta do OBD sempre; a do CAN só com a escuta em uso (perfil com sinais e ESP32 escolhido). */
/* Estado do adaptador de escuta (ESP32), das linhas "# ..." do firmware: aba Sensores. */
const ESP_SENSOR = { ok: '正常', ausente: '未找到', 'sem resposta': '无响应' };
function renderEspCard(s) {
  const i = s.running ? s.canInfo : null;
  $('esp-card').hidden = !i;
  if (!i) return;
  const stale = i.statsAt != null && Date.now() - i.statsAt > 25000;
  const [txt, cls] = i.error ? ['错误', 'pill-bad'] : i.resting ? ['休眠', 'pill-warn']
    : stale ? ['无计数器', 'pill-warn'] : i.framesPerSec > 0 ? ['接收中', 'pill-ok'] : ['无数据帧', 'pill-warn'];
  $('esp-pill').textContent = txt;
  $('esp-pill').className = 'pill ' + cls;
  const parts = [
    '固件 ' + (i.firmware || '?'),
    i.bitrateKbps ? i.bitrateKbps + ' kbps' : null,
    i.framesPerSec != null ? fmt(i.framesPerSec, 0) + ' 帧/秒' : null,
    i.frames != null ? fmt(i.frames, 0) + ' 帧（ESP32）' : null,
    '应用已接收 ' + fmt(i.appFrames, 0),
    i.lost != null ? (i.lost ? fmt(i.lost, 0) + ' 帧丢失' : '无丢失') : null,
    i.busErrors ? fmt(i.busErrors, 0) + ' 个总线错误' : null,
    // Contadores do driver da rede (firmware 2.4): fila cheia ou quadro descartado pela correção da errata do ESP32
    i.rxMissed ? fmt(i.rxMissed, 0) + ' 帧被驱动丢弃' : null,
    i.rxOverrun ? fmt(i.rxOverrun, 0) + ' 次 FIFO 溢出' : null,
    'BMP180：' + (ESP_SENSOR[i.bmp] || '?'),
    'LSM6DS3：' + (ESP_SENSOR[i.lsm] || '?'),
    // Bússola só a partir do firmware 1.5; antes disso a linha não existe
    i.mag ? '指南针' + (i.magChip ? '（' + i.magChip.toUpperCase() + '）' : '') + '：' + (ESP_SENSOR[i.mag] || '?') : null,
    // Divisor da bateria só a partir do firmware 1.6
    i.batt ? '蓄电池：' + (ESP_SENSOR[i.batt] || '?') : null,
    i.restarts ? `已重启 ${i.restarts} 次` : null,
    // Firmware 2.5: motivo do último início e identidade do build (os mesmos textos do painel)
    i.bootReason ? '上次启动：' + (BOOT_REASON[i.bootReason] || i.bootReason) : null,
    i.abnormalRestarts ? `异常重启：${i.abnormalRestarts}` : null,
    i.core ? 'core ' + i.core + (i.idf ? ' · IDF ' + i.idf : '') + (i.elf ? ' · build ' + i.elf : '') : null,
    // Bluetooth da escuta: o que o celular recebe (linhas/s, maior pausa) e o que o ESP32 sente ao enviar
    i.linkLinesPerSec != null ? '蓝牙：' + fmt(i.linkLinesPerSec, 0) + ' 行/秒' : null,
    i.linkGapMaxMs != null ? '最长停顿 ' + fmt(i.linkGapMaxMs, 0) + ' ms' : null,
    i.btCongPerSec != null ? '卡顿 ' + fmt(i.btCongPerSec, 1) + '/s' : null,
    i.btWaitMaxMs != null ? '最长等待 ' + fmt(i.btWaitMaxMs, 0) + ' ms' : null,
    i.btFailBytes ? fmt(i.btFailBytes, 0) + ' 字节未发送' : null,
    i.linkDropped ? fmt(i.linkDropped, 0) + ' 行在应用内被丢弃' : null,
  ].filter(Boolean);
  const kv = $('esp-kv');
  kv.textContent = '';
  for (const p of parts) { const sp = document.createElement('span'); sp.textContent = p; kv.appendChild(sp); }
  const note = i.error ? `ESP32 已停止：${i.error}。它未向总线发送任何数据，将在 10 分钟后重试。`
    : i.resting ? '车辆总线停止，ESP32 已进入休眠；总线恢复后会自动唤醒。'
      : i.lost ? '数据帧丢失：ESP32 无法处理总线上的全部数据（队列已满）。'
        : i.btFailBytes || i.linkDropped ? '蓝牙数据丢失：手机未能及时接收。' : '';
  $('esp-note').textContent = note;
  $('esp-note').hidden = !note;
}

/* Saúde do adaptador e do app (os mesmos textos do painel, aba Saúde → "Adaptador (ESP32) e app"). */
const BOOT_REASON = {
  energia: '电源上电', pino_en: 'EN 按钮', programa: '程序重启', sono: '从休眠唤醒',
  queda_de_tensao: '电压跌落', travamento: '死机', cao_de_guarda: '看门狗（卡死并重启）', desconhecido: '未知',
};
const APP_EXIT = {
  USER_REQUESTED: ['用户关闭', 'normal'], USER_STOPPED: ['被用户强制停止', 'normal'],
  EXIT_SELF: ['应用自行退出', 'normal'], PACKAGE_UPDATED: ['应用更新', 'normal'],
  PACKAGE_STATE_CHANGE: ['应用被停用或更改', 'normal'], PERMISSION_CHANGE: ['权限已变更', 'normal'],
  LOW_MEMORY: ['内存不足', 'system'],
  SIGNALED: ['被系统终止（通常是厂商的电池优化）', 'system'],
  FREEZER: ['被 Android 冻结', 'system'], EXCESSIVE_RESOURCE_USAGE: ['资源使用过度', 'system'],
  DEPENDENCY_DIED: ['依赖的服务已停止', 'system'], OTHER: ['其他系统原因', 'system'],
  UNKNOWN: ['未知原因', 'system'], ANR: ['卡死无响应（ANR）', 'bug'], CRASH: ['应用错误', 'bug'],
  CRASH_NATIVE: ['应用原生错误', 'bug'], INITIALIZATION_FAILURE: ['启动失败', 'bug'],
};
const EXIT_KIND = { bug: '错误', system: '系统' };
const whenFmt = (ms) => new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
let adapterKey = null;
function renderAdapterCard(s) {
  const f = s.espFault || null;
  const exits = Array.isArray(s.appExits) ? s.appExits : [];
  const key = JSON.stringify([f, exits]);
  if (key === adapterKey) return;
  adapterKey = key;
  $('adapter-card').hidden = !f && !exits.length;
  if (!f && !exits.length) return;
  const bugs = exits.filter((e) => (APP_EXIT[e.reason] || [])[1] === 'bug').length;
  $('adapter-pill').textContent = f || bugs ? '注意' : '一切正常';
  $('adapter-pill').className = 'pill ' + (f || bugs ? 'pill-warn' : 'pill-ok');
  $('adapter-fault').textContent = f
    ? `接收于 ${whenFmt(f.receivedAt)}` + (f.task ? `，任务 ${f.task}` : '') + (f.firmware ? `，固件 ${f.firmware}` : '')
      + `。地址：${[f.pc, ...(f.backtrace || [])].filter(Boolean).join(' ')}` + (f.elf ? `（build ${f.elf}）` : '')
    : 'ESP32 未记录任何故障（固件 2.5 或更高版本）。';
  const list = $('adapter-exits');
  list.textContent = '';
  if (!exits.length) {
    const p = document.createElement('div');
    p.className = 'muted';
    p.textContent = '未记录任何退出（Android 11 或更高版本）。';
    list.appendChild(p);
  }
  for (const e of exits) {
    const [label, kind] = APP_EXIT[e.reason] || [e.reason, 'system'];
    const row = document.createElement('div');
    row.className = 'sc-row';
    const n = document.createElement('span');
    n.textContent = whenFmt(e.at);
    const b = document.createElement('b');
    b.textContent = (EXIT_KIND[kind] ? EXIT_KIND[kind] + ' · ' : '') + label;
    row.append(n, b);
    list.appendChild(row);
  }
}

/* Fontes cruzadas: de onde vem cada valor e as conferências entre o carro, o ESP32 e o celular. */
const crossRows = {};
function crossSet(key, name, text) {
  let el = crossRows[key];
  if (!el) {
    const row = document.createElement('div');
    row.className = 'sc-row';
    const n = document.createElement('span');
    n.textContent = name;
    el = document.createElement('b');
    row.append(n, el);
    $('cross-values').appendChild(row);
    crossRows[key] = el;
  }
  el.parentNode.hidden = text == null;
  if (text != null && el.textContent !== text) el.textContent = text;
}
const SRC = { esp32: 'ESP32', celular: '手机（备用）' };
const ENGINE_SRC = { rpm: '按转速', tensao: '按电压', vibracao: '按振动' };
function renderCrossCard(s) {
  $('cross-card').hidden = !s.running;
  if (!s.running) return;
  const d = s.derived || {};
  const r = s.readings || {};
  const v = (id) => (typeof r[id] === 'number' ? r[id] : null);
  // Peças recomendadas que faltam: tudo funciona, mas com menos informação ou menos precisão
  const info = s.canInfo || {};
  const off = (v) => v === 'ausente' || v === 'sem resposta';
  const espOff = !s.canConfigured || s.canLink === 'lost';
  const missing = {
    esp: espOff ? '仅 ELM327（较慢）；无 ESP32 传感器' : null,
    lsm: !espOff && off(info.lsm) ? '运动数据来自手机，精度较低' : null,
    bmp: !espOff && off(info.bmp) ? (d.pressureSource ? '海拔来自手机气压计' : '无海拔，且无法校验 MAP 和倾斜角') : null,
    mag: !espOff && off(info.mag) ? '静止或无 GPS 时，航向仅靠手机指南针' : null,
    batt: !espOff && info.firmware && (off(info.batt) || info.batt == null)
      ? (info.batt == null ? '烧录固件 1.6 并安装分压器，才能通过 ESP32 查看蓄电池' : '无静置电压和启动压降')
      : null,
  };
  const lacking = Object.values(missing).some((x) => x);
  const warn = d.slopeSuspicious || d.positionEstimated || d.imuSource === 'celular';
  $('cross-pill').textContent = warn ? '注意' : lacking ? '精度较低' : '一切正常';
  $('cross-pill').className = 'pill ' + (warn || lacking ? 'pill-warn' : 'pill-ok');
  crossSet('pos', '位置', d.positionEstimated
    ? `无 GPS 估算 · ${fmt(d.estDistanceM || 0, 0)} m · ±${fmt(d.estAccuracyM || 0, 0)} m`
    : s.gps ? 'GPS' : '无 GPS');
  crossSet('factor', '车速系数（GPS）', d.speedFactor != null
    ? `${fmt(d.speedFactor, 3)} · 已校验 ${fmt(d.speedFactorKm, 0)} km`
    : `学习中 · ${fmt(d.speedFactorKm || 0, 1)}/5 km（30 km/h 以上直线路段）`);
  crossSet('speedsrc', '车速来源', d.speedSource === 2 ? 'CAN 总线（仪表）' : d.speedSource === 1 ? 'OBD (010D)' : null);
  crossSet('fuelsrc', '油耗来源', d.fuelSource === 1 ? '喷射（CAN 总线）' : d.fuelSource === 2 ? '按 MAP 计算' : null);
  crossSet('ve', '效率表', d.veCellsPct != null ? `已对照喷射学习 ${fmt(d.veCellsPct, 0)}%` : null);
  crossSet('imucal', '传感器校准', d.imuCalState == null ? null
    : ['学习中', '就绪', '重新校准中（模块被移动）'][d.imuCalState] || String(d.imuCalState));
  crossSet('imutemp', '传感器温度', d.imuTempC != null
    ? `${fmt(d.imuTempC, 1)} °C` + (d.gyroTempComp ? ' · 陀螺仪温度漂移补偿' : '')
    : null);
  crossSet('rough', '路面粗糙度', d.roughnessG != null ? `${fmt(d.roughnessG, 3)} g` : null);
  crossSet('engine', '发动机', d.engineOn == null ? '无来源' : (d.engineOn ? '运行中 ' : '已熄火 ') + (ENGINE_SRC[d.engineSource] || ''));
  crossSet('imu', '运动', d.imuSource ? SRC[d.imuSource] || d.imuSource : '无传感器');
  crossSet('press', '气压与海拔', d.pressureSource ? SRC[d.pressureSource] || d.pressureSource : '无传感器');
  crossSet('slope', '海拔校验的倾斜角', d.slopeDiffDeg != null
    ? `差值 ${fmt(Math.abs(d.slopeDiffDeg), 1)}°` + (d.slopeSuspicious ? '：请重新执行“水平归零”和“校准前方”' : ' · 正常')
    : d.imuSource && d.pressureSource ? '校验中（需行驶约 2 km）' : null);
  crossSet('amb', '外部温度（估算）', d.ambientC != null
    ? `${fmt(d.ambientC, 0)} °C · ${d.ambientSource === 'partida' ? '冷启动时按进气估算' : '行驶中按进气估算'}`
    : null);
  const bv = v('esp_batt_v');
  const parts = [];
  if (bv != null) parts.push(`${fmt(bv, 2)} V 当前`);
  if (d.battRestV != null) parts.push(`静置 ${fmt(d.battRestV, 2)} V` + (d.battRestSocPct != null ? `（电量 ≈ ${fmt(d.battRestSocPct, 0)}%）` : ''));
  if (d.battCrankV != null) parts.push(`启动 ${fmt(d.battCrankV, 2)} V` + (d.battCrankV < 9.6 ? '（偏弱）' : ''));
  if (d.battDiffV != null) parts.push(`${d.battDiffV >= 0 ? '+' : '−'}${fmt(Math.abs(d.battDiffV), 2)} V 车载`);
  crossSet('batt', 'ESP32 蓄电池', parts.length ? parts.join(' · ') : null);
  // Partida pela linha do ESP32 (firmware 2.4): tempo girando, tentativas e quando o alternador começou a carregar
  const crank = [];
  if (d.battCrankS != null) crank.push(`${fmt(d.battCrankS, 1)} s 转动` + (d.battCrankAttempts > 1 ? `，共 ${d.battCrankAttempts} 次尝试` : ''));
  if (d.battCrankPeakV != null) crank.push(`峰值 ${fmt(d.battCrankPeakV, 2)} V`);
  if (d.battCrankRecoverS != null) crank.push(`发电机在 ${fmt(d.battCrankRecoverS, 1)} s 后开始充电`);
  crossSet('crank', '启动', crank.length ? crank.join(' · ') : null);
  crossSet('relearn', '加油后的混合比', d.fuelRelearnPct != null
    ? `ECU 重新学习中 · ${fmt(d.fuelRelearnPct, 0)}%（3,8 km 或 1,2 L）；混合比和效率表暂缓`
    : null);
  crossSet('battgain', '蓄电池学习系数', d.battGainAuto != null
    ? `×${fmt(d.battGainAuto, 3)}（相对当前系数，仅供参考；校准位于设置）`
    : null);
  // Recomendadas que faltam, com o que se perde
  crossSet('miss-esp', '缺少 ESP32（推荐）', missing.esp);
  crossSet('miss-lsm', '缺少 LSM6DS3（推荐）', missing.lsm);
  crossSet('miss-bmp', '缺少 BMP180（推荐）', missing.bmp);
  crossSet('miss-mag', '缺少 GY-273（推荐）', missing.mag);
  crossSet('miss-batt', '蓄电池分压器（推荐）', missing.batt);
}

function renderCanPill(s, status) {
  if (s.running && runningSince === null) runningSince = Date.now();
  if (!s.running) runningSince = null;
  const pill = $('can-pill');
  // O OBD (ELM327) é obrigatório: a etiqueta dele aparece sempre; a do CAN, só com a escuta em uso.
  status.textContent = 'OBD · ' + status.textContent;
  pill.hidden = !s.canConfigured;
  if (!s.canConfigured) return;
  const ativo = s.running && s.power !== 'SHUTTING_DOWN';   // encerrando: já mostra desligado
  const [text, cls] = ativo ? (CAN_PILL[s.canLink] || CAN_PILL.connecting) : ['CAN · 已关闭', 'pill'];
  pill.textContent = text;
  pill.className = cls;
  pill.title = s.canStatus || '';

  const dialog = $('can-dialog');
  if (s.running && s.canLink === 'connected' && dialog.open) dialog.close();
  if (s.running && s.canLink === 'connected') canSeenFor = runningSince;
  // Uma pergunta por captura, só no começo e só se o ESP32 ainda não conectou nenhuma vez. Se ele conectou e caiu
  // depois (carro desligado, USB da multimídia sem energia), a etiqueta mostra "sem conexão" e pronto.
  if (!s.running || canWarnedFor === runningSince || canSeenFor === runningSince || s.canLink === 'connected') return;
  if (Date.now() - runningSince < CAN_WARN_AFTER_MS) return;
  // Viagem retomada ou tela aberta no meio da captura: o começo já passou
  if (Date.now() - (s.tripStartedAt || runningSince) > CAN_WARN_WINDOW_MS) return;
  canWarnedFor = runningSince;
  if (!dialog.open && typeof dialog.showModal === 'function') dialog.showModal();
}

/** Chamado pelo app a cada atualização (ligado em app-main.js, depois de tudo carregado). */
let endedTripId = null;
function onTelemetry(s) {
  if (lastState && lastState.profileId !== s.profileId && s.profileId) {
    meta = parse(bridge.getProfileMeta(), meta);
    setupGauge();
    Dash.setMeta(meta);
  }
  const wasRunning = lastState && lastState.running;
  // Resumo ao encerrar: guarda a viagem em andamento e, quando a captura termina, mostra o resumo dela
  if (s.running && s.tripId) endedTripId = s.tripId;
  if (wasRunning && !s.running && endedTripId) { scheduleTripSummary(endedTripId); endedTripId = null; }
  lastState = s;
  updateDriveState(s);
  // Firmware do ESP32: fecha a pergunta com o carro andando e pergunta quando a captura termina
  if (typeof fwOnState === 'function') fwOnState(s, wasRunning);
  // Senha do Bluetooth da escuta: o cartão acompanha a conexão (aceita, recusada)
  if (typeof senhaOnState === 'function') senhaOnState(s);
  // Ajustes: com a captura rodando, o nível acompanha a estimativa (exceto enquanto é editado).
  const fl = $('fuel-level');
  if (s.running && s.derived && s.derived.fuelRemainingL != null && document.activeElement !== fl) fl.value = s.derived.fuelRemainingL.toFixed(1);
  // Ajustes: com a escuta CAN, o hodômetro acompanha o painel do carro (exceto enquanto é editado).
  const odo = s.running && s.readings ? s.readings.odometer_km : null;
  if (Number.isFinite(odo) && document.activeElement !== $('odometer')) $('odometer').value = String(Math.round(odo));
  $('odometer-source').hidden = !Number.isFinite(odo);
  Dash.update(s);
  renderComputer(s);
  if (!!wasRunning !== !!s.running) updateDashMode();
  $('notif-warning').hidden = s.notificationsEnabled !== false;
  $('bgloc-warning').hidden = s.backgroundLocation !== false;
  const roles = meta.roles || {};
  const r = s.readings || {};
  const dash = meta.dashboard || { rpmMax: 7000, rpmRedline: 6000 };

  // Cabeçalho
  const [label, cls] = STATUS[s.connection] || ['--', 'pill'];
  const status = $('status');
  status.textContent = s.power === 'IDLE_CONFIRMATION' ? '已停止 — 待确认' : label;
  status.className = s.power === 'IDLE_CONFIRMATION' ? 'pill pill-warn' : cls;
  status.title = s.statusMessage || '';
  if (s.diagRecording && s.running) status.textContent += ' ● REC';
  renderCanPill(s, status);
  renderEspCard(s);
  renderCrossCard(s);
  renderAdapterCard(s);
  const toggle = $('toggle');
  const encerrando = s.running && s.power === 'SHUTTING_DOWN';
  toggle.textContent = encerrando ? '正在结束…' : s.running ? '结束' : '启动';
  toggle.className = 'btn ' + (s.running ? 'btn-danger' : 'btn-primary');
  toggle.disabled = encerrando;

  // RPM
  const rpm = r[roles.rpm || 'rpm'];
  $('rpm-text').textContent = fmt(rpm);
  const frac = rpm == null ? 0.0001 : Math.max(0.0001, Math.min(1, rpm / dash.rpmMax));
  const arc = $('rpm-value');
  arc.setAttribute('d', arcPath(0, frac));
  arc.classList.toggle('redline', rpm != null && rpm >= dash.rpmRedline);

  // Câmbio: P parado, D andando, R de ré (a marcha estimada e o aviso de troca saíram)
  const d = s.derived || {};
  const gear = $('gear');
  gear.textContent = d.driveState == null ? '' : ['P', 'D', 'R'][d.driveState] || '';
  gear.className = 'gear';

  // Velocidade
  const rawSpeed = r[roles.speed || 'speed'];
  $('speed').textContent = fmt(Number.isFinite(rawSpeed) ? rawSpeed * (1 + (dash.speedCorrectionPct || 0) / 100) : rawSpeed);
  $('gps-speed').textContent = s.gps && s.gps.ageMs < 5000 ? fmt(s.gps.speedKmh) : '--';
  $('trip-line').textContent = `${fmt(s.tripDistanceKm, 1)} km 本次行程`;

  // Temperatura
  const ct = r[roles.coolant || 'coolant_temp'];
  $('coolant').textContent = fmt(ct);
  const fill = $('thermo-fill');
  const t = meta.thermal;
  fill.style.width = ct == null ? '0' : thermoPct(ct) + '%';
  let band = '', color = 'var(--blue)';
  if (t && ct != null) {
    if (ct > t.criticalC) { band = '严重'; color = 'var(--red)'; }
    else if (ct >= t.fanStage2C) { band = '风扇 2 档'; color = 'var(--yellow)'; }
    else if (ct >= t.fanStage1C) { band = '风扇 1 档'; color = 'var(--accent)'; }
    else if (ct >= t.thermostatOpenC) { band = '正常'; color = 'var(--accent)'; }
    else { band = '升温中'; }
  }
  fill.style.background = color;
  $('temp-band').textContent = band;

  // Consumo e elétrica
  setNum($('kml'), d.instantKmPerL != null ? fmt(d.instantKmPerL, 1) + ' km/l' : (d.fuelLph === 0 && rpm > 300 ? '断油' : '--'));
  $('lph').textContent = `${fmt(d.fuelLph, 2)} L/h`;
  setNum($('avg-kml'), d.tripKmPerL != null ? fmt(d.tripKmPerL, 1) + ' km/l' : '--');
  $('fuel-used').textContent = `${fmt(d.tripFuelUsedL, 2)} L 已用` + (d.tripCost != null ? ` · R$ ${fmt(d.tripCost, 2)}` : '');
  $('fuel-left').textContent = fmt(d.fuelRemainingL, 1);
  $('volts').textContent = fmt(r[roles.voltage || 'battery_volts'], 1);
  $('tps').textContent = fmt(r[roles.throttle || 'throttle'], 0);
  $('map').textContent = fmt(r[roles.map || 'map'], 0);

  // Alertas
  const alerts = $('alerts');
  alerts.replaceChildren();
  (s.alerts || []).forEach((a) => {
    const el = document.createElement('div');
    el.className = 'alert ' + a.level;
    el.textContent = a.message;
    alerts.appendChild(el);
  });

  // DTCs
  const mil = r.mil_on;
  const milEl = $('mil');
  milEl.textContent = mil == null ? 'MIL --' : (mil >= 1 ? 'MIL 点亮' : 'MIL 熄灭');
  milEl.className = 'pill ' + (mil >= 1 ? 'pill-bad' : mil == null ? '' : 'pill-ok');
  const dtcs = $('dtcs');
  const conf = s.confirmedDtcs || [], pend = s.pendingDtcs || [];
  const dtcKey = conf.join() + '|' + pend.join() + '|' + aiReady() + '|' + s.connection;
  if (dtcKey === lastDtcKey) {
    // nada mudou: não recria a lista (os botões continuam clicáveis)
  } else if (conf.length + pend.length === 0) {
    dtcs.className = 'dtc-list muted';
    dtcs.textContent = s.connection === 'STREAMING' ? '无活动故障。' : '尚未读取到故障。';
  } else {
    dtcs.className = 'dtc-list';
    dtcs.replaceChildren();
    conf.forEach((c) => dtcs.appendChild(chip(c, 'confirmed')));
    pend.forEach((c) => dtcs.appendChild(chip(c, 'pending')));
    if (aiReady()) {
      [...conf.map((c) => [c, 'confirmed']), ...pend.map((c) => [c, 'pending'])].forEach(([c, k]) => {
        const b = document.createElement('button');
        b.className = 'btn btn-small dtc-ai';
        b.textContent = '分析 ' + c + '（AI）';
        b.addEventListener('click', () => explainDtc({ code: c, kind: k, description: dtcText(c) }));
        dtcs.appendChild(b);
      });
    }
  }
  lastDtcKey = dtcKey;
  renderFaultsNow(conf, pend, s);
  renderAlarmStatus(s);
  renderSensorCal(s);

  renderMonitors(s.readiness);

  // Sensores
  (meta.outputs || []).forEach((o) => {
    const el = document.getElementById('sensor-' + o.id);
    if (!el) return;
    const v = r[o.id];
    el.classList.toggle('stale', v == null);
    setNum(el.querySelector('.val'), v == null ? '--' : `${fmt(v, o.decimals)} ${o.unit}`);
  });
  $('disabled-pids').textContent = (s.disabledPids || []).length
    ? 'ECU 不支持：' + s.disabledPids.join(', ')
    : (s.adapterVersion ? '适配器：' + s.adapterVersion : '');
};

/** Monitores de prontidão da ECU (0101) em Detalhes. */
let lastMonitorsKey = null;
function renderMonitors(r) {
  const key = JSON.stringify(r || null);
  if (key === lastMonitorsKey) return;
  lastMonitorsKey = key;
  const pill = $('monitors-pill');
  if (!r) { pill.textContent = '--'; pill.className = 'pill'; return; }
  const pending = r.monitors.filter((m) => !m.complete).length;
  pill.textContent = r.allComplete ? '全部完成' : `${pending} 项检测中`;
  pill.className = 'pill ' + (r.allComplete ? 'pill-ok' : '');
  const box = $('monitors');
  box.className = 'monitors';
  box.innerHTML = html`${r.monitors.length ? r.monitors.map((m) =>
    html`<span class="mon ${m.complete ? 'ok' : 'pending'}">${mark(m.complete ? 'ok' : 'wait')} ${m.name}</span>`) : 'ECU 未提供监测项信息。'}`;
}

const dtcText = (code) => dtcDescribe(code, meta.dtcDescriptions).text;

function chip(code, kind) {
  const el = document.createElement('span');
  el.className = 'dtc ' + kind;
  const desc = dtcText(code);
  el.textContent = code + (kind === 'pending' ? '（待定）' : '') + (desc ? ' · ' + desc : '');
  return el;
}
