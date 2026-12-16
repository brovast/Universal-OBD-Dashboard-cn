'use strict';
/* Roteiro de captura: passos guiados por voz e vibração que gravam marcas no arquivo de diagnóstico.
   Início manual, fim automático. Só marca e lê: nada vai ao carro. Os arquivos app-*.js compartilham o
   escopo global e são carregados em ordem (index.html). */
const SCRIPT_TICK_MS = 200;
const SCRIPT_PREPARE_S = 3;
const SCRIPT_MOVING_KMH = 3;
const SCRIPT_PROGRESS_KEY = 'capture-script-progress';
let scriptData = null;
let scriptStep = null;
let scriptRunState = null;
let scriptProgress = {};

/* Progresso do dia: some sozinho no dia seguinte. Só conveniência; as marcas ficam no arquivo de diagnóstico. */
function scriptToday() { return new Date().toISOString().slice(0, 10); }
function scriptLoadProgress() {
  try {
    const p = JSON.parse(localStorage.getItem(SCRIPT_PROGRESS_KEY) || '{}');
    scriptProgress = (p.day === scriptToday() && p.steps) || {};
  } catch (e) { scriptProgress = {}; }
}
function scriptSaveProgress() {
  try { localStorage.setItem(SCRIPT_PROGRESS_KEY, JSON.stringify({ day: scriptToday(), steps: scriptProgress })); } catch (e) { /* sem armazenamento */ }
}

function scriptReading(ids) {
  const r = (lastState && lastState.readings) || {};
  for (const id of ids) if (id && Number.isFinite(r[id])) return r[id];
  return null;
}
function scriptSpeed() {
  const roles = meta.roles || {};
  const v = [scriptReading([roles.speed || 'speed']), scriptReading(['can_speed'])];
  const g = lastState && lastState.gps;
  if (g && g.ageMs < 5000 && Number.isFinite(g.speedKmh)) v.push(g.speedKmh);
  const known = v.filter((x) => x !== null);
  return known.length ? Math.max(...known) : null;
}
function scriptRpm() {
  const roles = meta.roles || {};
  return scriptReading([roles.rpm || 'rpm', 'can_rpm']);
}

/** Pode começar um passo? Só com a captura gravando e o carro parado, exceto os passos do passageiro. */
function scriptReadiness() {
  const s = lastState;
  if (!s || !s.running) return { ok: false, text: '请点击应用顶部的“启动”并等待连接。标记将写入采集文件。' };
  if (!s.diagRecording) return { ok: false, text: '本次采集未开启诊断记录。请在 设置 → 诊断 中勾选“诊断记录”，结束后重新开始采集。' };
  const v = scriptSpeed();
  const passenger = !!(scriptStep && scriptStep.passenger);
  if (passenger) return { ok: true, passenger: true, text: '乘客步骤：仅乘客操作手机，驾驶员只需专心驾驶。' };
  if (v !== null && v > SCRIPT_MOVING_KMH) return { ok: false, text: '车辆行驶中：步骤仅在车辆静止时可运行（乘客步骤除外）。' };
  const esp = s.canStatus ? ` ${s.canStatus}.` : '';
  return { ok: true, text: `采集正在记录，可以开始。${esp}` };
}

function scriptMark(fields) {
  return bridge.captureMark(JSON.stringify(Object.assign({ script: scriptData.profile_id || 'generic', step: scriptStep.id }, fields)));
}

function scriptStepsFlat() {
  return (scriptData.groups || []).flatMap((g) => g.steps || []);
}

function scriptRenderList() {
  const box = $('script-list');
  box.replaceChildren();
  const legend = document.createElement('p');
  legend.className = 'muted small';
  legend.textContent = '★ = 几乎所有车辆都会提供的数据（参考值、发动机、油箱、灯光和空调）：请先完成这些步骤。其余步骤因车而异。带有“（乘客）”的步骤由副驾乘客在车辆行驶时完成。车辆没有的项目可跳过。';
  box.appendChild(legend);
  (scriptData.groups || []).forEach((g) => {
    const sec = document.createElement('div');
    sec.className = 'script-group';
    const h = document.createElement('h3');
    h.textContent = g.title;
    sec.appendChild(h);
    if (g.note) {
      const p = document.createElement('p');
      p.className = 'muted small';
      p.textContent = g.note;
      sec.appendChild(p);
    }
    (g.steps || []).forEach((st) => {
      const b = document.createElement('button');
      const state = scriptProgress[st.id];
      b.className = 'btn script-step' + (state ? ' ' + state : '');
      const t = document.createElement('span');
      t.className = 'st-title';
      t.textContent = (st.priority ? '★ ' : '') + st.title;
      const m = document.createElement('span');
      m.className = 'st-mark';
      m.textContent = state === 'done' ? '✓ 已完成' : state === 'skipped' ? '已跳过' : '';
      b.append(t, m);
      b.addEventListener('click', () => scriptOpenStep(st));
      sec.appendChild(b);
    });
    box.appendChild(sec);
  });
}

function scriptRenderReady() {
  const r = scriptReadiness();
  const el = $('script-ready');
  el.textContent = r.text;
  el.className = 'script-ready small ' + (r.ok ? 'ok' : 'bad');
  $('script-start').disabled = !r.ok || !!scriptRunState;
  if (scriptStep && !scriptRunState) {
    const rpm = scriptRpm();
    let warn = '';
    if (scriptStep.engine === 'on' && rpm !== null && rpm < 300) warn = '此步骤要求发动机启动。';
    if (scriptStep.engine === 'off' && rpm !== null && rpm > 300) warn = '此步骤要求发动机关闭、点火开关打开。';
    $('script-step-warn').textContent = warn;
    $('script-step-warn').hidden = !warn;
  }
}

/** Passos do roteiro em fases com duração. Eventos viram uma fase só, até o limite de tempo. */
function scriptPhases(st) {
  if (st.pattern) {
    const p = st.pattern;
    const out = [];
    for (let i = 1; i <= p.repeat; i++) {
      out.push({ kind: 'on', say: p.on, s: p.on_s, n: i });
      out.push({ kind: 'off', say: p.off, s: p.off_s, n: i });
    }
    return out;
  }
  if (st.phases) return st.phases.map((ph, i) => ({ kind: 'phase', say: ph.say, s: ph.s, n: i + 1 }));
  if (st.zones) return [{ kind: 'events', say: '当指针指向对应位置时点击', s: st.max_s, n: 1 }];
  return [{ kind: 'events', say: '当情况发生时点击按钮', s: st.max_s, n: 1 }];
}

/** Passos com botões que a pessoa toca (eventos ou grupos): terminam com "Finalizar teste". */
function scriptTapStep(st) { return !!(st.events || st.zones); }

/* ---------------------------------------------------------------- Medição da bateria (multímetro) */
/* Cada ponto grava, no mesmo instante, o multímetro (digitado) e o que o ESP32 (cru e corrigido), a rede do carro
   e o OBD leem. Os pontos do dia ficam na tela para o resumo; o arquivo de diagnóstico guarda tudo para análise. */
const BAT_PONTOS_KEY = 'roteiro.bateria';
let batPontos = {};
let batMinPartida = null;
function batLoad() {
  try {
    const p = JSON.parse(localStorage.getItem(BAT_PONTOS_KEY) || '{}');
    batPontos = (p.day === scriptToday() && p.pontos) || {};
  } catch (e) { batPontos = {}; }
}
function batSave() {
  try { localStorage.setItem(BAT_PONTOS_KEY, JSON.stringify({ day: scriptToday(), pontos: batPontos })); } catch (e) { /* sem armazenamento */ }
}
const batFator = () => { const c = parse(bridge.getSensorCalibration(), {}); return (c.battery && c.battery.factor) || 1; };
function batLeituras() {
  const roles = meta.roles || {};
  const esp = scriptReading(['esp_batt_v']);
  const fator = batFator();
  return { esp, espCru: esp != null ? esp / fator : null, fator, rede: scriptReading(['can_voltage']), obd: scriptReading([roles.voltage || 'battery_volts']), rpm: scriptRpm() };
}
function batLinha(box, nome, valor) {
  const row = document.createElement('div');
  row.className = 'kv';
  const n = document.createElement('span');
  n.textContent = nome;
  const v = document.createElement('b');
  v.textContent = valor;
  row.append(n, v);
  box.appendChild(row);
}
const batV = (v) => (v == null ? '—' : `${fmt(v, 2)} V`);
function batRenderLive() {
  if (!scriptStep || !scriptStep.measure) return;
  const l = batLeituras();
  // Na partida, guarda a menor tensão crua que o ESP32 mostrou com esta tela aberta
  const minNow = scriptReading(['esp_batt_min']);
  const cand = [l.espCru, minNow != null ? minNow / l.fator : null].filter((x) => x != null);
  if (scriptStep.id === 'bat_crank' && cand.length) batMinPartida = Math.min(batMinPartida == null ? Infinity : batMinPartida, ...cand);
  const box = $('sm-live');
  box.replaceChildren();
  batLinha(box, 'ESP32（已修正）', batV(l.esp));
  batLinha(box, 'ESP32 原始值', batV(l.espCru) + (l.fator !== 1 ? ` · 修正 ×${fmt(l.fator, 3)}` : ''));
  if (scriptStep.id === 'bat_crank') batLinha(box, '本页期间 ESP32 最低值（原始）', batV(batMinPartida));
  batLinha(box, '车辆电网', batV(l.rede));
  batLinha(box, 'OBD（ELM327）', batV(l.obd));
  batLinha(box, '转速', l.rpm == null ? '—' : `${fmt(l.rpm, 0)} rpm`);
}
function batResumo() {
  const box = $('sm-resumo');
  box.replaceChildren();
  const pts = scriptStepsFlat().filter((s) => s.measure && batPontos[s.id]).map((s) => ({ step: s, p: batPontos[s.id] }));
  if (!pts.length) { $('sm-aplicar').hidden = true; return; }
  const t = document.createElement('p');
  t.className = 'muted small';
  t.textContent = '今日测量点（万用表 ÷ ESP32 原始值）：';
  box.appendChild(t);
  pts.forEach(({ step, p }) => batLinha(box, step.title.replace(/^(?:Bateria|蓄电池)[:：]\s*/, ''), `${fmt(p.multimetro, 2)} V ÷ ${fmt(p.espCru, 2)} V = ×${fmt(p.fator, 3)}`));
  // Sugestão: a mediana dos pontos fora da partida (na partida, o ESP32 e o multímetro não pegam o mesmo instante)
  const fora = pts.filter(({ step }) => step.id !== 'bat_crank').map(({ p }) => p).sort((a, b) => a.fator - b.fator);
  if (!fora.length) { $('sm-aplicar').hidden = true; return; }
  const med = fora[Math.floor(fora.length / 2)];
  const variacao = fora[fora.length - 1].fator - fora[0].fator;
  const s = document.createElement('p');
  s.className = 'small';
  s.textContent = `建议：×${fmt(med.fator, 3)}（${fora.length} 个测量点的中位数）。`
    + (variacao > 0.05 ? ` 注意：各测量点之间相差 ×${fmt(variacao, 3)}；这通常是线路或接地损耗，而非校准问题。` : '');
  box.appendChild(s);
  $('sm-aplicar').hidden = false;
  $('sm-aplicar').textContent = `应用 ×${fmt(med.fator, 3)} 作为校准`;
  $('sm-aplicar').dataset.fator = String(med.fator);
  $('sm-aplicar').dataset.multimetro = String(med.multimetro);
  $('sm-aplicar').dataset.esp = String(med.espCru);
}
function batRegistrar() {
  const ready = scriptReadiness();
  if (!ready.ok) { toast(ready.text, true); return; }
  const multimetro = parseFloat(String($('sm-multimetro').value).replace(',', '.'));
  if (!Number.isFinite(multimetro) || multimetro < 5 || multimetro > 16) { toast('请输入万用表电压值（例如：12,6）。', true); return; }
  const l = batLeituras();
  const espCru = scriptStep.id === 'bat_crank' ? batMinPartida : l.espCru;
  if (espCru == null) { toast('ESP32 尚未上报蓄电池电压。请等待读数出现。', true); return; }
  const fator = multimetro / espCru;
  const p = { multimetro, espCru, esp: l.esp, rede: l.rede, obd: l.obd, rpm: l.rpm, fator, em: Date.now() };
  const num = (v, d) => (v == null ? '-' : v.toFixed(d));
  const res = scriptMark({ phase: 'measure', label: scriptStep.title, value: num(multimetro, 2),
    note: `multimetro=${num(multimetro, 2)} esp_cru=${num(espCru, 3)} esp=${num(l.esp, 3)} rede=${num(l.rede, 2)} obd=${num(l.obd, 2)} rpm=${num(l.rpm, 0)} fator=${num(fator, 4)} ajuste=${num(l.fator, 3)}` });
  if (res !== 'ok') { toast(res, true); return; }
  batPontos[scriptStep.id] = p;
  batSave();
  scriptProgress[scriptStep.id] = 'done';
  scriptSaveProgress();
  $('sm-multimetro').value = '';
  toast(`已记录测量点：万用表 ${fmt(multimetro, 2)} V，×${fmt(fator, 3)}。`);
  batResumo();
}

function scriptOpenStep(st) {
  if (scriptRunState) return;
  scriptStep = st;
  // Passo de medição: painel próprio, sem contagem nem "Iniciar passo"
  $('script-measure').hidden = !st.measure;
  if (st.measure) {
    batLoad();
    batMinPartida = null;
    $('sm-multimetro').value = '';
    batRenderLive();
    batResumo();
  }
  $('script-list').hidden = true;
  $('script-run').hidden = false;
  $('script-step-title').textContent = (st.priority ? '★ ' : '') + st.title;
  const total = st.measure ? 0 : scriptPhases(st).reduce((a, p) => a + p.s, 0);
  const how = st.pattern ? `${st.pattern.on} ${st.pattern.on_s} s → ${st.pattern.off} ${st.pattern.off_s} s，重复 ${st.pattern.repeat} 次。` : '';
  const length = st.measure ? '不限时：待数值稳定后输入万用表读数并记录。'
    : st.zones ? '不限固定时长：完成后点击“结束测试”。'
    : st.events ? `最长 ${Math.round(st.max_s / 60)} min；完成后点击“结束测试”。` : `约 ${Math.ceil((total + SCRIPT_PREPARE_S) / 60)} min。`;
  $('script-step-before').textContent = [st.before, how, length].filter(Boolean).join(' ');
  $('script-live').hidden = true;
  $('script-summary').hidden = true;
  $('script-start').hidden = !!st.measure;
  $('script-start').textContent = '开始步骤';
  $('script-stop').hidden = true;
  $('script-skip').hidden = false;
  $('script-back').disabled = false;
  scriptRenderReady();
}

function scriptBackToList() {
  if (scriptRunState) return;
  scriptStep = null;
  $('script-run').hidden = true;
  $('script-list').hidden = false;
  scriptRenderList();
  scriptRenderReady();
}

function scriptButtons(box, labels, onClick) {
  box.replaceChildren();
  labels.forEach((l) => {
    const b = document.createElement('button');
    b.className = 'btn';
    b.textContent = l;
    b.addEventListener('click', () => onClick(l, b));
    box.appendChild(b);
  });
}

function scriptStart() {
  const ready = scriptReadiness();
  if (!ready.ok) { toast(ready.text, true); return; }
  const res = scriptMark({ phase: 'step_start', label: scriptStep.title });
  if (res !== 'ok') { toast(res, true); return; }
  const st = scriptStep;
  scriptRunState = { phases: scriptPhases(st), index: -1, phaseAt: 0, startedAt: Date.now(), timer: null, events: [] };
  $('script-start').hidden = true;
  $('script-skip').hidden = true;
  $('script-stop').hidden = false;
  $('script-stop').textContent = scriptTapStep(st) ? '结束测试' : '停止步骤';
  $('script-stop').className = scriptTapStep(st) ? 'btn btn-primary' : 'btn btn-danger';
  $('script-back').disabled = true;
  $('script-live').hidden = false;
  $('script-live').className = 'script-live';
  $('script-step-warn').hidden = true;
  $('script-event-log').textContent = '';
  $('script-say').textContent = '请准备';
  $('script-phase').textContent = st.title;
  bridge.captureSpeak('请准备。' + st.title);
  bridge.captureVibrate(80);
  const choices = $('script-choices');
  choices.hidden = !st.choices;
  if (st.choices) {
    scriptButtons(choices, st.choices.options, (opt) => {
      const ph = scriptRunState && scriptRunState.phases[scriptRunState.index];
      scriptMark({ phase: 'choice', label: st.choices.label + (ph ? ' · ' + ph.say : ''), value: opt });
      toast(`${st.choices.label}：${opt}`);
    });
    const label = document.createElement('div');
    label.className = 'label small muted';
    label.textContent = st.choices.label + '：';
    choices.prepend(label);
  }
  const events = $('script-events');
  events.hidden = !scriptTapStep(st);
  events.className = st.zones ? 'script-zones' : 'script-buttons';
  const tap = (ev, btn) => {
    const roles = meta.roles || {};
    const temp = scriptReading([roles.coolant || 'coolant_temp', 'can_coolant_temp']);
    const speed = scriptSpeed();
    const value = [speed === null ? '' : `${fmt(speed)} km/h`, temp === null ? '' : `${fmt(temp)} °C`].filter(Boolean).join(' · ');
    if (scriptMark({ phase: 'event', label: ev, value }) !== 'ok') return;
    bridge.captureVibrate(150);
    events.querySelectorAll('.btn').forEach((b) => b.classList.toggle('picked', b === btn));
    scriptRunState.events.push(`${new Date().toLocaleTimeString('pt-BR')} · ${ev}${value ? ' · ' + value : ''}`);
    $('script-event-log').textContent = scriptRunState.events.slice(-4).join('\n');
  };
  if (st.events) scriptButtons(events, st.events, tap);
  if (st.zones) {
    events.replaceChildren();
    st.zones.forEach((z) => {
      const card = document.createElement('div');
      card.className = 'script-zone zone-' + z.color;
      const one = z.options.length === 1 && z.options[0] === z.label;
      if (!one) {
        const title = document.createElement('div');
        title.className = 'zone-title';
        title.textContent = z.label;
        card.appendChild(title);
      }
      z.options.forEach((opt) => {
        const b = document.createElement('button');
        b.className = 'btn';
        b.textContent = opt;
        const label = one ? opt : `${z.label} ${opt.toLowerCase()}`;
        b.addEventListener('click', () => tap(label, b));
        card.appendChild(b);
      });
      events.appendChild(card);
    });
  }
  scriptRunState.phaseAt = Date.now() + SCRIPT_PREPARE_S * 1000;
  scriptRunState.timer = setInterval(scriptTick, SCRIPT_TICK_MS);
  scriptTick();
}

function scriptEnterPhase(i) {
  const run = scriptRunState;
  run.index = i;
  const ph = run.phases[i];
  run.phaseAt = Date.now();
  scriptMark({ phase: ph.kind === 'events' ? 'phase' : ph.kind, n: ph.n, label: ph.say });
  $('script-say').textContent = ph.say;
  $('script-live').className = 'script-live ' + (ph.kind === 'on' ? 'on' : ph.kind === 'off' ? 'off' : '');
  const total = run.phases.length;
  $('script-phase').textContent = scriptStep.zones ? '指针每次改变位置时再次点击。' : scriptStep.pattern ? `${ph.kind === 'on' ? '通电' : '断电'} · 第 ${ph.n} 次，共 ${scriptStep.pattern.repeat} 次` : `第 ${i + 1} 阶段，共 ${total} 阶段`;
  if (ph.kind !== 'events') bridge.captureSpeak(ph.say);
  bridge.captureVibrate(ph.kind === 'on' ? 400 : ph.kind === 'off' ? 150 : 250);
}

function scriptTick() {
  const run = scriptRunState;
  if (!run) return;
  const v = scriptSpeed();
  if (!scriptStep.passenger && v !== null && v > SCRIPT_MOVING_KMH) { scriptFinish('moving'); return; }
  if (!lastState || !lastState.running) { scriptFinish('capture_stopped'); return; }
  const now = Date.now();
  if (run.index < 0) {
    const left = Math.ceil((run.phaseAt - now) / 1000);
    $('script-count').textContent = String(Math.max(0, left));
    if (now >= run.phaseAt) scriptEnterPhase(0);
    return;
  }
  const ph = run.phases[run.index];
  const end = run.phaseAt + ph.s * 1000;
  if (now >= end) {
    if (run.index + 1 < run.phases.length) scriptEnterPhase(run.index + 1);
    else scriptFinish('done');
    return;
  }
  const left = Math.ceil((end - now) / 1000);
  $('script-count').textContent = scriptStep.zones ? '' : ph.kind === 'events' ? `${Math.floor((now - run.phaseAt) / 60000)}:${String(Math.floor(((now - run.phaseAt) / 1000) % 60)).padStart(2, '0')}` : String(left);
}

const SCRIPT_RESULTS = {
  done: '步骤已完成。', cancelled: '步骤已中断。', moving: '步骤已中断：车辆移动了。',
  capture_stopped: '步骤已中断：采集已停止。',
};

function scriptFinish(result) {
  const run = scriptRunState;
  if (!run) return;
  clearInterval(run.timer);
  scriptRunState = null;
  // Eventos terminam quando a pessoa encerra: isso conta como concluído
  const ok = result === 'done' || (result === 'cancelled' && scriptTapStep(scriptStep));
  scriptMark({ phase: 'step_end', result: ok ? 'done' : result });
  bridge.captureSpeak(ok ? '步骤结束。' : SCRIPT_RESULTS[result]);
  bridge.captureVibrate(ok ? 600 : 300);
  if (ok) { scriptProgress[scriptStep.id] = 'done'; scriptSaveProgress(); }
  $('script-stop').hidden = true;
  $('script-start').hidden = false;
  $('script-start').textContent = ok ? '重做步骤' : '重试';
  $('script-skip').hidden = false;
  $('script-back').disabled = false;
  $('script-say').textContent = ok ? '步骤结束' : '已中断';
  $('script-count').textContent = '';
  $('script-phase').textContent = '';
  $('script-live').className = 'script-live';
  $('script-summary').hidden = false;
  const fmtTime = (t) => new Date(t).toLocaleTimeString('pt-BR');
  $('script-result').textContent = `${ok ? '步骤已完成。' : SCRIPT_RESULTS[result]} ${fmtTime(run.startedAt)} → ${fmtTime(Date.now())}`;
  $('script-step-after').textContent = scriptStep.after || '';
  $('script-step-after').hidden = !scriptStep.after;
  $('script-note').value = '';
  scriptRenderReadings();
  scriptRenderReady();
}

/** Leituras no fim do passo: o que a captura tem agora de rotação, temperaturas, tensão, tanque e hodômetro. */
function scriptRenderReadings() {
  const box = $('script-readings');
  box.replaceChildren();
  const r = (lastState && lastState.readings) || {};
  const roles = meta.roles || {};
  const ids = [roles.rpm || 'rpm', 'can_rpm', roles.coolant || 'coolant_temp', 'can_coolant_temp', roles.voltage || 'battery_volts', 'can_voltage',
    'fuel_level_pct', 'odometer_km'];
  const outputs = Object.fromEntries((meta.outputs || []).map((o) => [o.id, o]));
  // Sinais da escuta CAN e do app não estão nas saídas do perfil: nomes legíveis em vez do id interno
  const EXTRA = {
    can_rpm: { name: '转速（仪表盘）', unit: 'rpm' }, can_coolant_temp: { name: '发动机温度（仪表盘）', unit: '°C' },
    can_voltage: { name: '电压（仪表盘）', unit: 'V', decimals: 1 }, fuel_level_pct: { name: '油箱液位', unit: '%' },
    odometer_km: { name: '里程表', unit: 'km' }, rpm: { name: '转速', unit: 'rpm' },
    coolant_temp: { name: '发动机温度', unit: '°C' }, battery_volts: { name: '电压（OBD）', unit: 'V', decimals: 1 },
  };
  [...new Set(ids)].filter((id) => Number.isFinite(r[id])).forEach((id) => {
    const o = outputs[id] || EXTRA[id] || { name: id, unit: '' };
    const row = document.createElement('div');
    row.className = 'kv';
    const name = document.createElement('span');
    name.textContent = o.name;
    const val = document.createElement('b');
    val.textContent = `${fmt(r[id], o.decimals || 0)} ${o.unit || ''}`.trim();
    row.append(name, val);
    box.appendChild(row);
  });
  if (!box.childElementCount) box.textContent = '当前无读数。';
}

function scriptNextStep() {
  const all = scriptStepsFlat();
  const i = all.findIndex((s) => s.id === scriptStep.id);
  const next = all.slice(i + 1).find((s) => !scriptProgress[s.id]) || all[i + 1];
  if (next) scriptOpenStep(next); else scriptBackToList();
}

function scriptOpenPanel() {
  const r = parse(bridge.getCaptureScript(), { ok: false, error: '响应无效' });
  if (!r.ok) { toast(r.error || '采集向导不可用。', true); return; }
  scriptData = r.script;
  scriptLoadProgress();
  $('script-title').textContent = scriptData.title || '采集向导';
  $('script-panel').hidden = false;
  window.scriptPanelOpen = true;
  updateDashMode();
  scriptBackToList();
}

function scriptClosePanel() {
  if (scriptRunState) {
    if (!confirm('中断正在进行的步骤？')) return;
    scriptFinish('cancelled');
  }
  $('script-panel').hidden = true;
  window.scriptPanelOpen = false;
  updateDashMode();
}

$('script-open').addEventListener('click', scriptOpenPanel);
$('script-close').addEventListener('click', scriptClosePanel);
$('script-back').addEventListener('click', scriptBackToList);
$('script-start').addEventListener('click', scriptStart);
$('script-stop').addEventListener('click', () => scriptFinish('cancelled'));
$('script-skip').addEventListener('click', () => {
  if (scriptRunState) return;
  if (lastState && lastState.running && lastState.diagRecording) scriptMark({ phase: 'skip' });
  scriptProgress[scriptStep.id] = 'skipped';
  scriptSaveProgress();
  scriptNextStep();
});
$('script-next').addEventListener('click', scriptNextStep);
$('sm-registrar').addEventListener('click', batRegistrar);
$('sm-aplicar').addEventListener('click', (e) => {
  const d = e.currentTarget.dataset;
  okOrToast(bridge.applyBatteryFactor(Number(d.fator), Number(d.multimetro), Number(d.esp)), `校准已应用：×${fmt(Number(d.fator), 3)}。ESP32 电池读数现已修正。`);
  batRenderLive();
});
// Confere antes de começar: a voz fala em português e o celular vibra forte no "liga" e curto no "desliga"
$('script-test').addEventListener('click', () => {
  bridge.captureSpeak('语音测试。开。');
  bridge.captureVibrate(400);
  setTimeout(() => { bridge.captureSpeak('关。'); bridge.captureVibrate(150); }, 2000);
  toast('您应听到“开”并伴随强振动，2 s 后听到“关”并伴随短振动。');
});
$('script-note-save').addEventListener('click', () => {
  const note = $('script-note').value.trim();
  if (!note) return;
  if (okOrToast(scriptMark({ phase: 'note', note }), '备注已写入诊断文件。')) $('script-note').value = '';
});
let scriptKeptAt = 0;
setInterval(() => {
  if (!window.scriptPanelOpen) return;
  if (!scriptRunState) scriptRenderReady();
  if (scriptStep && scriptStep.measure && !$('script-run').hidden) batRenderLive();
  // Parado por muito tempo entre um passo e outro, a captura não pode encerrar
  if (lastState && lastState.running && Date.now() - scriptKeptAt > 60000) { scriptKeptAt = Date.now(); bridge.captureKeepAlive(); }
}, 1000);
