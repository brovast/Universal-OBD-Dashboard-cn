// Monitores de prontidão (SAE J1979, PID 0101 bytes B, C e D), como o app (Readiness.kt; nomes conferidos por teste):
// quais autodiagnósticos a central suporta e se já completaram desde a última vez que os códigos foram apagados.

/** Byte B: bits 0–2 = suportado, bits 4–6 = incompleto (1) para os monitores contínuos. */
export const CONTINUOUS = [['misfire', '失火'], ['fuel_system', '燃油系统'], ['components', '组件']];

/** Bytes C (suportado) e D (incompleto), motor a gasolina/etanol. */
export const SPARK = [
  ['catalyst', '催化器'], ['heated_catalyst', '加热催化器'], ['evap', '蒸发排放系统（碳罐）'],
  ['secondary_air', '二次空气系统'], ['ac_refrigerant', '空调制冷剂'], ['o2_sensor', '氧传感器'],
  ['o2_heater', '氧传感器加热器'], ['egr', '废气再循环（EGR）'],
];

/** Bytes C e D, motor diesel. */
export const COMPRESSION = [
  ['nmhc_catalyst', 'NMHC 催化器'], ['nox_scr', 'NOx/SCR'], ['reserved2', '保留'],
  ['boost', '涡轮增压压力'], ['reserved4', '保留'], ['exhaust_sensor', '排气传感器'],
  ['pm_filter', '颗粒捕集器'], ['egr_vvt', 'EGR/VVT'],
];

const isByte = (v) => Number.isInteger(v) && v >= 0 && v <= 255;

/**
 * Decodifica os três bytes; null se algum faltar. Devolve os monitores suportados, quantos estão em teste e o texto da
 * etiqueta, iguais aos do app ("Todos completos" ou "N em teste").
 */
export function decodeReadiness(b, c, d) {
  if (![b, c, d].every(isByte)) return null;
  const diesel = (b & 0x08) !== 0;
  const monitors = [];
  CONTINUOUS.forEach(([id, name], i) => {
    if ((b >> i) & 1) monitors.push({ id, name, complete: ((b >> (i + 4)) & 1) === 0 });
  });
  (diesel ? COMPRESSION : SPARK).forEach(([id, name], i) => {
    if ((c >> i) & 1 && !id.startsWith('reserved')) monitors.push({ id, name, complete: ((d >> i) & 1) === 0 });
  });
  const pending = monitors.filter((m) => !m.complete).length;
  const allComplete = monitors.length > 0 && pending === 0;
  return { diesel, monitors, pending, allComplete, label: allComplete ? '全部完成' : `${pending} 项检测中` };
}

/** A prontidão que a API manda ({ b, c, d, at }) pronta para a tela, ou null. */
export function readinessView(r) {
  if (!r) return null;
  const out = decodeReadiness(r.b, r.c, r.d);
  return out && { ...out, at: r.at };
}
