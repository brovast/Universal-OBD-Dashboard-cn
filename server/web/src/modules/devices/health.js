// Saúde do carro ao longo do tempo: leitura em texto e dados dos gráficos a partir do resumo diário da API, e o
// pré-diagnóstico do app decidido aqui com as mesmas regras dele (health-rules.json, cópia do arquivo do app) a partir
// das observações de cada viagem. Cada achado diz o que olhar, sem dar diagnóstico fechado.
import { readFileSync } from 'node:fs';

/** Regras do pré-diagnóstico, iguais às do app (um teste confere a cópia com o arquivo do app). */
export const HEALTH_RULES = JSON.parse(readFileSync(new URL('./health-rules.json', import.meta.url), 'utf8'));

const RECENT_DAYS = 14;
const MIN_DAYS = 3;
const DAY_MS = 86_400_000;

const avg = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);
/** Mediana como a do app (HealthMonitor.median). */
export function median(list) {
  const s = [...list].sort((a, b) => a - b);
  if (!s.length) return null;
  return s.length % 2 === 1 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
}
const nf = (v, d = 1) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });

/** Média de um campo nos dias que o têm, entre os índices [from, to). */
function mean(days, key, from = 0, to = days.length) {
  return avg(days.slice(from, to).map((d) => d[key]).filter((v) => v != null && Number.isFinite(v)));
}
function count(days, key, from = 0, to = days.length) {
  return days.slice(from, to).filter((d) => d[key] != null).length;
}

/**
 * Achados dos últimos 14 dias com dados. level: ok | warn | bad | info (o selo usa ícone + texto, nunca só cor).
 * [days] em ordem de data, como a API devolve. Os limites são os do pré-diagnóstico do app (health-rules.json) e, na
 * temperatura, os do perfil do carro ([limits] com dash.fan2C e dash.criticalC), para nunca contradizer o estado dele.
 */
export function healthFindings(days, limits = null, rules = HEALTH_RULES) {
  const recentFrom = Math.max(0, days.length - RECENT_DAYS);
  const out = [];
  const add = (topic, level, text) => out.push({ topic, level, text });
  const enough = (key) => count(days, key, recentFrom) >= MIN_DAYS;
  const fmt = (v, d = 1) => nf(v, d);
  const L = rules.limits;

  if (enough('stftWarmAvg')) {
    // Como no app: vale a mediana dos últimos dias (a correção varia muito de um dia para outro), contra ±15 %
    const limit = rules.rollingRules.stft_cruise;
    const lastDays = days.slice(recentFrom).map((d) => d.stftWarmAvg).filter((v) => v != null && Number.isFinite(v)).slice(-rules.repeatWindow);
    const s = median(lastDays);
    const mean14 = mean(days, 'stftWarmAvg', recentFrom);
    const before = count(days, 'stftWarmAvg', 0, recentFrom) >= MIN_DAYS ? mean(days, 'stftWarmAvg', 0, recentFrom) : null;
    if (s > limit) add('混合气', 'warn', `喷射正在增加 ${fmt(s)}% 燃油（最近几天的中位数；混合气偏稀）。建议检查漏气、喷油嘴和燃油滤清器。`);
    else if (s < -limit) add('混合气', 'warn', `喷射正在减少 ${fmt(-s)}% 燃油（最近几天的中位数；混合气偏浓）。建议检查空气滤清器、氧传感器和燃油压力。`);
    else add('混合气', 'ok', `燃油修正为 ${fmt(s)}%（最近几天的中位数），在正常范围（±${fmt(limit, 0)}%）内。`);
    if (before != null && Math.abs(mean14 - before) >= 4) {
      add('混合气', 'info', `与此前几周相比，修正值从 ${fmt(before)}% 变为 ${fmt(mean14)}%。更换燃料（乙醇燃料 × 汽油）也会影响该值。`);
    }
  }

  if (enough('voltsOffAvg')) {
    const v = mean(days, 'voltsOffAvg', recentFrom);
    const low = Math.min(...days.slice(recentFrom).map((d) => d.voltsOffMin).filter((x) => x != null));
    const lowText = Number.isFinite(low) ? `（最低 ${fmt(low, 2)} V）` : '';
    if (v < L.restLowV) add('蓄电池', 'warn', `发动机熄火时蓄电池电压 ${fmt(v, 2)} V${lowText}：电量偏低。请检测蓄电池。`);
    else if (v < 12.4) add('蓄电池', 'ok', `发动机熄火时蓄电池电压 ${fmt(v, 2)} V，略低于理想值（12,4 V 或以上）。`);
    else add('蓄电池', 'ok', `发动机熄火时蓄电池电压 ${fmt(v, 2)} V。`);
  }

  if (enough('voltsRunningAvg')) {
    const v = mean(days, 'voltsRunningAvg', recentFrom);
    if (v < L.chargeLowV) add('发电机', 'warn', `发动机运转时电压为 ${fmt(v, 2)} V：发电机可能发电不足（正常为 13,5 至 14,7 V）。`);
    else if (v > L.chargeSevereV) add('发电机', 'bad', `发动机运转时电压为 ${fmt(v, 2)} V，远高于正常值：请尽快检查发电机调节器（过充会损坏蓄电池）。`);
    else if (v > L.chargeHighV) add('发电机', 'warn', `发动机运转时电压为 ${fmt(v, 2)} V，高于正常值：请检查发电机调节器。`);
    else add('发电机', 'ok', `发动机运转时充电电压 ${fmt(v, 2)} V。`);
  }

  if (enough('coolantWarmAvg')) {
    const critical = limits?.['dash.criticalC'] ?? L.criticalC;
    const fan2 = limits?.['dash.fan2C'] ?? L.fan2C;
    const t = mean(days, 'coolantWarmAvg', recentFrom);
    const max = Math.max(...days.slice(recentFrom).map((d) => d.coolantMax).filter((x) => x != null));
    if (max > critical) add('冷却', 'bad', `发动机温度达到 ${fmt(max, 0)} °C，超过配置档案的临界温度（${fmt(critical, 0)} °C）。请检查冷却液液位、风扇和节温器。`);
    else if (t > fan2) add('冷却', 'warn', `热机平均工作温度 ${fmt(t, 0)} °C，高于风扇二挡温度（${fmt(fan2, 0)} °C）。`);
    else add('冷却', 'ok', `热机平均温度 ${fmt(t, 0)} °C（最高 ${fmt(max, 0)} °C）。`);
  }

  if (enough('lambdaPostSd')) {
    // Indício à parte: o estado do Escape vem da sonda pós nas viagens (pré-diagnóstico do app), não daqui
    const sd = mean(days, 'lambdaPostSd', recentFrom);
    if (sd > 0.2) add('催化器', 'info', `催化器后氧传感器波动较大（${fmt(sd, 2)} V）：可能是催化器效率下降。建议结合预诊断的排气项一起检查。`);
    else add('催化器', 'ok', `催化器后氧传感器稳定（波动 ${fmt(sd, 2)} V）。`);
  }

  if (days.slice(recentFrom).some((d) => d.milOn)) add('喷射', 'bad', '最近几天发动机故障灯亮起。请查看故障标签页。');
  return out;
}

/** Pré-diagnóstico do app por viagem (health.<subsistema>: 0 normal, 1 atenção, 2 verificar), da última amostra. */
const APP_HEALTH = [
  ['central', '控制单元（喷射）'], ['cooling', '冷却'], ['electric', '电气'], ['intake', '进气'], ['idle', '怠速'],
  ['mixture', '混合气'], ['exhaust', '排气'], ['sensors', '温度传感器'], ['clutch', '离合器'],
];
export function appHealth(metrics) {
  const m = metrics || {};
  return APP_HEALTH.map(([id, topic]) => {
    const v = m[`health.${id}`];
    const level = typeof v === 'number' ? ['ok', 'warn', 'bad'][Math.round(v)] : null;
    return level ? { topic, level } : null;
  }).filter(Boolean);
}

/** Séries dos gráficos: datas e um array por medida (null onde o dia não tem a leitura). */
export function healthCharts(days) {
  const pick = (key, d = 2) => days.map((x) => (x[key] == null ? null : Number(x[key].toFixed(d))));
  return {
    labels: days.map((d) => d.day.split('-').reverse().slice(0, 2).join('/')),
    stftWarm: pick('stftWarmAvg', 1),
    stftIdle: pick('stftIdleAvg', 1),
    voltsOff: pick('voltsOffAvg'),
    voltsRunning: pick('voltsRunningAvg'),
    coolantWarm: pick('coolantWarmAvg', 1),
    coolantMax: pick('coolantMax', 1),
    lambdaSd: pick('lambdaPostSd', 3),
  };
}

// ---------------------------------------------------------------- Pré-diagnóstico com as regras do app
const LEVELS = ['NO_DATA', 'LEARNING', 'OK', 'WATCH', 'ALERT'];
/** Selo de cada estado: o mesmo texto do app; ícone + texto, nunca só cor. */
const LEVEL_VIEW = {
  NO_DATA: { label: '无数据', tone: 'muted', icon: 'fa-circle-minus' },
  LEARNING: { label: '学习中', tone: 'muted', icon: 'fa-hourglass-half' },
  OK: { label: '正常', tone: 'ok', icon: 'fa-circle-check' },
  WATCH: { label: '注意', tone: 'warn', icon: 'fa-triangle-exclamation' },
  ALERT: { label: '需检查', tone: 'bad', icon: 'fa-circle-exclamation' },
};
const ESP_BATT = 'esp_batt';

function away(rule, value, base) {
  if (rule.bothWays) return Math.abs(value - base) > rule.margin;
  if (rule.below) return value < base - rule.margin;
  return value > base + rule.margin;
}

/** Normal móvel do carro, como HealthHistory.movingBaseline: viagens antes das últimas [repeatWindow]. */
export function movingBaseline(list, rules = HEALTH_RULES) {
  const older = list.slice(0, Math.max(0, list.length - rules.repeatWindow));
  if (older.length >= rules.baselineTrips) return median(older.map((e) => e.value));
  if (list.length >= rules.baselineTrips) return median(list.slice(0, rules.baselineTrips).map((e) => e.value));
  return null;
}

/**
 * Mudança pequena e constante (CUSUM), como HealthHistory.drift: { dir: 1 subiu ou -1 desceu, from: normal das primeiras
 * viagens, to: mediana das últimas } ou null.
 */
export function driftOf(id, list, rules = HEALTH_RULES) {
  const d = rules.drift;
  const rule = d?.checks?.[id];
  if (!rule || list.length < d.refTrips + d.minAfter) return null;
  const ref = list.slice(0, d.refTrips).map((e) => e.value);
  const mu = median(ref);
  const sigma = Math.max(1.4826 * median(ref.map((v) => Math.abs(v - mu))), rule.sigmaMin);
  let up = 0;
  let down = 0;
  for (const e of list.slice(d.refTrips)) {
    const z = (e.value - mu) / sigma;
    up = Math.max(0, up + z - d.k);
    down = Math.max(0, down - z - d.k);
  }
  const upOk = (rule.bothWays || !rule.below) && up > d.h;
  const downOk = (rule.bothWays || rule.below) && down > d.h;
  let dir = 0;
  if (upOk && (!downOk || up >= down)) dir = 1;
  else if (downOk) dir = -1;
  if (!dir) return null;
  return { dir, from: mu, to: median(list.slice(-rules.repeatWindow).map((e) => e.value)) };
}

/** Estado de uma checagem, como HealthHistory.check ([list] da viagem mais antiga para a mais nova). */
export function checkState(id, list, rules = HEALTH_RULES) {
  if (!list.length) return { id, level: 'NO_DATA', last: null, flaggedRecent: 0, recent: 0 };
  const base = movingBaseline(list, rules);
  const rule = rules.baselineRules[id];
  const eff = rule && base != null ? list.map((e) => ({ ...e, flagged: e.flagged || away(rule, e.value, base) })) : list;
  const recent = eff.slice(-rules.repeatWindow);
  const flagged = recent.filter((e) => e.flagged).length;
  const last = eff[eff.length - 1];
  const limit = rules.rollingRules[id];
  if (limit != null) {
    const level = recent.length >= rules.repeatMin && Math.abs(median(recent.map((e) => e.value))) > limit ? 'WATCH' : 'OK';
    return { id, level, last, flaggedRecent: recent.filter((e) => Math.abs(e.value) > limit).length, recent: recent.length };
  }
  const drift = driftOf(id, list, rules);
  let level = 'OK';
  if (recent.some((e) => e.severe)) level = 'ALERT';
  else if (flagged >= rules.repeatMin) level = 'WATCH';
  else if (drift) level = 'WATCH';
  else if (rule && base == null) level = 'LEARNING';
  return { id, level, last, flaggedRecent: flagged, recent: recent.length, drift };
}

const subsystemOf = (check, rules) => (check === ESP_BATT ? 'electric' : rules.groups.find((g) => g.checks.includes(check))?.id);

/**
 * Viagens de cada checagem como o app as guarda: sem as de antes de a parte ser zerada, da mais antiga para a mais
 * nova e só as últimas [keep].
 */
export function tripsByCheck(trips = [], resets = {}, rules = HEALTH_RULES) {
  const by = new Map();
  for (const t of trips) {
    const reset = resets[subsystemOf(t.check, rules)];
    if (reset != null && t.at <= reset) continue;
    if (!by.has(t.check)) by.set(t.check, []);
    by.get(t.check).push(t);
  }
  for (const [k, list] of by) by.set(k, list.sort((a, b) => a.at - b.at).slice(-rules.keep));
  return by;
}

/** Estado de cada parte, como HealthHistory.subsystems (a Central vem do nível mandado pelo app). */
export function decideHealth(trips = [], resets = {}, centralLevel = null, rules = HEALTH_RULES) {
  const by = tripsByCheck(trips, resets, rules);
  const worst = (levels) => levels.reduce((w, l) => (LEVELS.indexOf(l) > LEVELS.indexOf(w) ? l : w), 'NO_DATA');
  return [
    { id: 'central', level: centralLevel ?? 'NO_DATA', checks: [] },
    ...rules.groups.map((g) => {
      const checks = g.checks.map((c) => checkState(c, by.get(c) ?? [], rules));
      return { id: g.id, level: worst(checks.map((c) => c.level)), checks };
    }),
  ];
}

// Textos iguais aos do app (app-manutencao.js: HL_SUB, HL_CHECK, HL_EMPTY).
const fmt = (v, d = 0) => (v == null || Number.isNaN(v) ? '--' : nf(v, d));
export const HEALTH_SUBSYSTEMS = {
  central: '控制单元（喷射）', cooling: '冷却', electric: '电气', intake: '进气', idle: '怠速',
  mixture: '混合气', exhaust: '排气', sensors: '温度传感器', clutch: '离合器',
};
function soc(v) {
  const t = [[11.89, 0], [12.06, 25], [12.24, 50], [12.45, 75], [12.65, 100]];
  if (v == null || v < 10 || v > 13.5) return '';
  let p = 100;
  if (v <= t[0][0]) p = 0;
  else if (v < t[4][0]) {
    const i = t.findIndex((x) => x[0] >= v);
    p = t[i - 1][1] + (v - t[i - 1][0]) / (t[i][0] - t[i - 1][0]) * (t[i][1] - t[i - 1][1]);
  }
  return `（若蓄电池已静置数小时，电量 ≈ ${fmt(p, 0)}%）`;
}
const CHECK_TEXT = {
  warmup: (v, f) => (f ? `达到 80 °C 用了 ${fmt(v, 0)} min：节温器可能卡在常开位置（或天气很冷）。` : `冷启动后 ${fmt(v, 0)} min 达到 80 °C。`),
  road_cool: (v, f) => (f ? '热机行驶时冷却液降至 75 °C 以下：节温器可能卡在常开位置。' : '行驶中温度保持正常。'),
  overheat: (v, f) => (f ? `达到 ${fmt(v, 0)} °C，并在风扇二挡温度以上持续了一段时间：请检查冷却液液位、风扇和节温器。` : `最高 ${fmt(v, 0)} °C。`),
  charging: (v, f) => (f ? `${fmt(v, 2)} V（1.500 rpm 以上）：${v < 13.5 ? '发电机可能发电不足' : '高于正常值，请检查发电机调节器'}（正常为 13,5 至 14,7 V）。` : `1.500 rpm 以上为 ${fmt(v, 2)} V。`),
  rest_v: (v, f) => (f ? `启动前静置电压 ${fmt(v, 2)} V：蓄电池亏电或电量不足。` : `静置电压 ${fmt(v, 2)} V${soc(v)}。`),
  crank_v: (v, f) => (f ? `启动时降至 ${fmt(v, 2)} V，低于本车正常值或 9,6 V：蓄电池性能下降或起动机负荷过大。` : `启动电压 ${fmt(v, 2)} V。`),
  crank_s: (v, f) => (f ? `启动累计转动 ${fmt(v, 1)} s，超过正常值：检查蓄电池、起动机、燃油泵或点火系统。` : `${fmt(v, 1)} s 启动成功。`),
  idle_vacuum: (v, f) => (f ? `怠速时 MAP 为大气压的 ${fmt(v * 100, 0)}%，高于本车正常值：真空度不足。建议检查漏气、软管、碳罐和气缸压力。` : `怠速时 MAP 为大气压的 ${fmt(v * 100, 0)}%。`),
  map_offset: (v, f) => (f ? `发动机熄火时 MAP 传感器读数比大气压${v > 0 ? '高' : '低'} ${fmt(Math.abs(v), 1)} kPa：传感器失准或软管堵塞。` : `发动机熄火时 MAP 传感器与大气压相差 ${fmt(v, 1)} kPa。`),
  idle_rpm: (v, f) => (f ? `热机怠速转速波动 ±${fmt(v, 0)} rpm：节气门体脏污、漏气或火花塞/高压线问题。` : `怠速转速稳定（±${fmt(v, 0)} rpm）。`),
  idle_level: (v, f) => (f ? `热机怠速为 ${fmt(v, 0)} rpm，偏离发动机手册要求或本车正常值：节气门体脏污、油门踏板或漏气。` : `热机怠速为 ${fmt(v, 0)} rpm。`),
  stft_idle: (v, f) => (f
    ? `怠速时喷射${v > 0 ? '增加' : '减少'} ${fmt(Math.abs(v), 1)}% 燃油，超出正常范围。若仅在怠速出现，最常见的是漏气（软管、进气歧管垫、碳罐阀）。`
    : `怠速混合气修正为 ${fmt(v, 1)}%。`),
  stft_cruise: (v, f) => (f
    ? `行驶时喷射${v > 0 ? '增加' : '减少'} ${fmt(Math.abs(v), 1)}% 燃油，超出正常范围。若怠速时也出现，指向燃油或喷射系统（泵、滤清器、喷油嘴、压力）或某个传感器。`
    : `行驶时混合气修正为 ${fmt(v, 1)}%。`),
  o2_post: (v, f) => (f
    ? `热机时催化器后氧传感器为 ${fmt(v, 2)} V，偏低：通常是排气在传感器之前漏入空气（垫片或孔洞）或传感器本身问题。`
    : `催化器后氧传感器为 ${fmt(v, 2)} V（催化器工作正常）。`),
  temp_plaus: (v, f) => (f
    ? `冷启动后，进气温度比冷却液温度${v > 0 ? '高' : '低'} ${fmt(Math.abs(v), 0)} °C；静置数小时后两者应接近。可能某个传感器不准（或车辆停在阳光下）。`
    : `冷启动时温度传感器读数吻合（差值 ${fmt(Math.abs(v), 0)} °C）。`),
  clutch_slip: (v, f) => (f
    ? `负荷下转速比挡位对应值高 ${fmt(v, 1)}%：离合器可能打滑（摩擦片磨损、压盘或拉线调整）。`
    : `负荷下离合器未打滑（差值 ${fmt(v, 1)}%）。`),
};
const CHECK_EMPTY = {
  warmup: '尚无冷启动数据。', road_cool: '尚无热机行驶路段数据。', overheat: '尚无热机数据。',
  charging: '尚无 1.500 rpm 以上路段数据。', rest_v: '静置电压：需要 ESP32 上的蓄电池分压电路。', crank_v: '启动压降：需要 ESP32 的蓄电池分压电路和 1.7 固件。',
  crank_s: '启动时长：需要 ESP32 的蓄电池分压电路和 2.4 固件。',
  idle_level: '尚无热机怠速数据。',
  idle_vacuum: '尚无热机怠速数据（静止、未开空调）。', map_offset: '尚无钥匙打开、发动机熄火时的读数。', idle_rpm: '尚无热机怠速数据。',
  stft_idle: '尚无热机怠速数据。', stft_cruise: '尚无热机轻负荷行驶路段数据。',
  o2_post: '尚无热机 5 min 后的数据（或配置档案不读取催化器后氧传感器）。',
  temp_plaus: '尚无车辆静置数小时后的冷启动数据。',
  clutch_slip: '尚无某挡位下的急加速数据（或配置档案没有挡位传动比）。',
};
const CENTRAL_TEXT = {
  NO_DATA: '尚无控制单元读数。',
  OK: '无故障灯，无故障码。',
  WATCH: '有待处理故障码（请查看故障标签页）。',
  ALERT: '发动机故障灯亮起或存在已确认故障码（请查看故障标签页）。',
};

/** Valor de cada checagem com CUSUM, como no app (HL_DRIFT_UNIT): [unidade, casas, multiplicador]. */
const DRIFT_UNIT = { rest_v: [' V', 2, 1], crank_v: [' V', 2, 1], crank_s: [' s', 1, 1], charging: [' V', 2, 1], idle_vacuum: ['%', 0, 100], idle_level: [' rpm', 0, 1] };
/** Frase da mudança pequena e constante, igual à do app (hlDriftText). */
export function driftText(id, d) {
  const [unit, digits, mult] = DRIFT_UNIT[id] ?? ['', 2, 1];
  return ` 正在缓慢变化：本车正常值为 ${fmt(d.from * mult, digits)}${unit}，最近行程为 ${fmt(d.to * mult, digits)}${unit}。`;
}

/** Linhas de uma checagem, como no app (renderHealth). */
function checkLine(c, rules) {
  if (!c.last) return { text: CHECK_EMPTY[c.id] || '无数据。', flag: false };
  const rolling = rules.rollingRules[c.id] != null;
  const shownFlag = c.last.flagged || (rolling && c.level === 'WATCH');
  const txt = CHECK_TEXT[c.id] ? CHECK_TEXT[c.id](c.last.value, shownFlag) : String(c.last.value);
  const rep = c.flaggedRecent ? ` 最近 ${c.recent} 次行程中有 ${c.flaggedRecent} 次超出正常范围。`
    : c.drift ? driftText(c.id, c.drift)
      : c.level === 'LEARNING' ? ` 正在学习本车正常值（${rules.baselineTrips} 次行程）。` : '';
  return { text: txt + rep, flag: c.level === 'WATCH' || c.level === 'ALERT' };
}

/**
 * Pré-diagnóstico para a aba Saúde, a partir das viagens guardadas no painel; null sem nenhuma viagem.
 * [centralValue] é o health.central da última amostra (0 normal, 1 atenção, 2 verificar).
 */
export function healthState(trips = [], resets = {}, centralValue = null, rules = HEALTH_RULES) {
  if (!trips.length) return null;
  const centralLevel = typeof centralValue === 'number' ? ['OK', 'WATCH', 'ALERT'][Math.round(centralValue)] ?? null : null;
  const subs = decideHealth(trips, resets, centralLevel, rules);
  const by = tripsByCheck(trips, resets, rules);
  const esp = by.get(ESP_BATT)?.at(-1);
  const worst = subs.reduce((w, s) => (LEVELS.indexOf(s.level) > LEVELS.indexOf(w) ? s.level : w), 'NO_DATA');
  const lastAt = Math.max(...trips.map((t) => t.at));
  return {
    ...LEVEL_VIEW[worst],
    level: worst,
    lastAt: new Date(lastAt),
    subsystems: subs.map((s) => {
      const lines = s.id === 'central' ? [{ text: CENTRAL_TEXT[s.level] ?? CENTRAL_TEXT.NO_DATA, flag: s.level === 'WATCH' || s.level === 'ALERT' }]
        : s.checks.map((c) => checkLine(c, rules));
      if (s.id === 'electric' && esp?.flagged) {
        lines.push({ text: `上次行程中 ESP32 读取的蓄电池电压比车载电网${esp.value < 0 ? '低' : '高'} ${fmt(Math.abs(esp.value), 1)} V：静置和启动数据已丢弃。这不是车辆故障；请检查板卡供电（保险丝、接头和接地）。`, flag: true });
      }
      return { id: s.id, name: HEALTH_SUBSYSTEMS[s.id] || s.id, level: s.level, ...LEVEL_VIEW[s.level], lines };
    }),
  };
}

/** Lista curta (parte e selo) para a ficha da oficina: só as partes com estado decidido, como o app manda. */
export function stateSummary(state) {
  const tone = { OK: 'ok', WATCH: 'warn', ALERT: 'bad' };
  return (state?.subsystems ?? []).filter((s) => tone[s.level]).map((s) => ({ topic: s.name, level: tone[s.level] }));
}

// ---------------------------------------------------------------- Desgaste lento
/** O que olhar em cada desgaste lento (antes, agora). */
const WEAR_TEXT = {
  rest_v: (a, b) => `静置蓄电池电压（ESP32）从 ${fmt(a, 2)} V 降至 ${fmt(b, 2)} V。建议在启动失败前检测蓄电池（及发电机充电）。`,
  crank_v: (a, b) => `启动电压从 ${fmt(a, 2)} V 降至 ${fmt(b, 2)} V：蓄电池正在逐渐衰减（或起动机负荷增大）。建议检测蓄电池。`,
  crank_s: (a, b) => `启动转动时间从 ${fmt(a, 1)} s 增加到 ${fmt(b, 1)} s：请检查蓄电池、起动机、火花塞和燃油泵。`,
  charging: (a, b) => `1.500 rpm 以上的发电机充电电压从 ${fmt(a, 2)} V 变为 ${fmt(b, 2)} V：建议检查皮带、发电机和调节器。`,
  idle_vacuum: (a, b) => `怠速 MAP 从大气压的 ${fmt(a * 100, 0)}% 升至 ${fmt(b * 100, 0)}%：真空度正在逐渐下降。建议检查真空软管、漏气和气缸压力。`,
  idle_level: (a, b) => `热机怠速从 ${fmt(a, 0)} rpm 变为 ${fmt(b, 0)} rpm：节气门体脏污、漏气或油门踏板。`,
  voltsOff: (a, b) => `发动机熄火时蓄电池电压（OBD 读取）从 ${fmt(a, 2)} V 降至 ${fmt(b, 2)} V。建议在启动失败前检测蓄电池。`,
};
const dayStr = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Mediana de um período a partir dos dias [{day, median, trips}], ou null sem o mínimo de dias e viagens. */
function period(rows, from, to, w) {
  const sel = rows.filter((r) => r.day >= from && r.day <= to && r.median != null);
  const trips = sel.reduce((a, r) => a + (r.trips ?? 1), 0);
  if (sel.length < w.minDays || trips < w.minTrips) return null;
  return median(sel.map((r) => r.median));
}

/**
 * Desgaste lento: o normal do app acompanha as viagens recentes e absorve uma piora lenta; aqui a mediana dos últimos
 * [recentDays] dias é comparada com a de [oldFromDays] a [oldToDays] dias atrás (precisa de dados nos dois períodos).
 * [wear] vem da API (mediana diária de cada checagem); a bateria pelo OBD vem do resumo diário.
 */
export function wearFindings(wear = [], days = [], resets = {}, now = Date.now(), rules = HEALTH_RULES) {
  const w = rules.wear;
  const recentFrom = dayStr(now - w.recentDays * DAY_MS);
  const oldFrom = dayStr(now - w.oldToDays * DAY_MS);
  const oldTo = dayStr(now - w.oldFromDays * DAY_MS);
  const today = dayStr(now);
  const out = [];
  let compared = 0;
  const compare = (key, rows, rule) => {
    const a = period(rows, oldFrom, oldTo, w);
    const b = period(rows, recentFrom, today, w);
    if (a == null || b == null) return false;
    compared += 1;
    if (away(rule, b, a)) out.push({ topic: '缓慢劣化', level: 'warn', text: WEAR_TEXT[key](a, b) });
    return true;
  };
  const done = new Set();
  for (const [check, rule] of Object.entries(w.checks)) {
    const reset = resets[subsystemOf(check, rules)];
    const since = reset != null ? dayStr(reset) : '';
    if (compare(check, wear.filter((r) => r.check === check && r.day > since), rule)) done.add(check);
  }
  // Sem o repouso pelo ESP32, a bateria pelo OBD com o motor desligado, do resumo diário (média do dia; ali vale só o
  // mínimo de dias, não o de viagens)
  if (!done.has('rest_v')) {
    const since = resets.electric != null ? dayStr(resets.electric) : '';
    compare('voltsOff', days.filter((d) => d.day > since && d.voltsOffAvg != null).map((d) => ({ day: d.day, median: d.voltsOffAvg, trips: w.minTrips })), w.voltsOff);
  }
  if (!out.length && compared) {
    out.push({ topic: '缓慢劣化', level: 'ok', text: `没有缓慢变化：最近 ${w.recentDays} 天与 ${w.oldFromDays} 至 ${w.oldToDays} 天前基本一致。` });
  }
  return out;
}

/**
 * Tudo da aba Saúde. [extra] traz o que a API manda junto com os dias (trips, resets, wear), os limites do perfil
 * (limits) e a última amostra (metrics, para o nível da Central).
 */
export function buildHealth(days, extra = {}) {
  const { trips = [], resets = {}, wear = [], limits = null, metrics = null, now = Date.now() } = extra;
  return {
    days: days.length,
    since: days.length ? days[0].day.split('-').reverse().join('/') : null,
    findings: [...healthFindings(days, limits), ...wearFindings(wear, days, resets, now)],
    chart: healthCharts(days),
    // tabela: os 30 dias mais recentes, do mais novo para o mais velho
    table: days.slice(-30).reverse().map((d) => ({ ...d, day: d.day.split('-').reverse().join('/') })),
    state: healthState(trips, resets, metrics?.['health.central'] ?? null),
  };
}
