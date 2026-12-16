// Aba Resumo: os textos da tela Resumo do app (app-resumo.js), com os mesmos nomes, a partir do
// /internal/devices/:id/summary (contas em server/api/src/consumo.js, iguais às do ConsumptionReport.kt).

const TZ = 'America/Sao_Paulo';
const FUEL = { gasoline: '汽油', ethanol: '乙醇燃料' };
const FUEL_TYPE = { gasoline: '汽油', gasoline_premium: '含添加剂汽油', ethanol: '乙醇燃料', mix: '混合燃料' };
const DAY = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit' });
const WHEN = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

const num = (v, d = 0) => (v == null || !Number.isFinite(v) ? '--' : v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }));
const brl = (v) => (v == null ? '--' : 'R$ ' + num(v, 2));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
function hours(s) {
  const m = Math.round((s || 0) / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

export function buildResumo(r) {
  if (!r) return null;
  const usageRow = (label, u, note) => ({
    label,
    parts: [
      `${num(u.km)} km`, plural(u.trips, '次行程', '次行程'), `行驶 ${hours(u.drivingS)}`, `估算 ${num(u.litersEst, 1)} L`,
      u.km > 0 && u.litersEst > 0.5 ? `${num(u.km / u.litersEst, 1)} km/l` : null,
      u.spent > 0 ? `加油花费 ${brl(u.spent)}` : null,
    ].filter(Boolean),
    note,
  });

  // Valor em destaque: número (fonte de telemetria) e unidade à parte; sem número, uma frase na fonte do texto.
  const med = (v, unit = '', dec = 0) => ({ value: typeof v === 'number' ? num(v, dec) : v, unit });
  const txt = (value) => ({ value, text: true });

  const c = r.current;
  let current = null;
  if (c) {
    const other = c.fuel === 'ethanol' ? '汽油' : '乙醇燃料';
    current = {
      fuel: FUEL[c.fuel],
      tone: c.fuel === 'ethanol' ? 'warning' : 'success',
      since: `自 ${WHEN.format(new Date(c.since))} 加油以来（${FUEL_TYPE[c.fuelType] ?? c.fuelType}）。`,
      km: med(c.km, 'km'),
      kmSub: c.kmSource === 'odometer' ? '按里程表' : '按已发送行程',
      kmPerL: c.kmPerL != null ? med(c.kmPerL, 'km/l', 1) : txt('里程尚少'),
      liters: `估算 ${num(c.litersEst, 1)} L`,
      cost: c.costEst != null ? med(brl(c.costEst)) : txt('无价格'),
      price: c.pricePerL != null ? `${brl(c.pricePerL)}/L` : '',
      fullTank: c.fullTankKm != null ? med(c.fullTankKm, 'km') : txt('里程尚少'),
      fullTankSub: c.fullTankKm != null ? `按此平均油耗 ${num(r.capacityL)} L` : '',
      compare: c.ratioToOther != null
        ? `达到${other}的 ${num(c.ratioToOther * 100)}%（完整油箱 ${num(c.otherKmPerL, 1)} km/l）。`
        : c.otherKmPerL != null ? `${other}在完整油箱中为 ${num(c.otherKmPerL, 1)} km/l；行驶 50 km 后显示对比。` : '',
    };
  }

  const side = (s) => ({
    kmPerL: s.kmPerL != null ? med(s.kmPerL, 'km/l', 1) : txt('无完整油箱数据'),
    sub: s.kmPerL == null ? '' : [s.estimated ? '估算（当前油箱）' : plural(s.tanks, '个完整油箱', '个完整油箱'),
      s.costPerKm != null ? `${brl(s.costPerKm)}/km` : null].filter(Boolean).join(' · '),
  });
  const verdict = [];
  if (r.ratio != null) {
    verdict.push(`本车乙醇燃料的续航为汽油的 ${num(r.ratio * 100)}%${r.ratioEstimated ? '（估算值，尚需跑完一个完整油箱）' : ''}。`);
    if (r.ethanolMaxPrice != null) verdict.push(`汽油为 ${brl(r.gasoline.lastPricePerL)} 时，乙醇燃料在 ${brl(r.ethanolMaxPrice)}/L 以内更划算。`);
    if (r.cheaper) verdict.push(`按最近支付价格，${r.cheaper === 'ethanol' ? '乙醇燃料' : '汽油'}每公里便宜 ${num(r.savingPct * 100)}%。`);
  } else {
    verdict.push('如需对比，还差两种燃料各一个完整油箱的数据（或当前油箱行驶 50 km）。');
  }

  return {
    // Mesmo card numérico da Visão geral: número grande e unidade à parte
    tiles: [
      { label: '7 天', value: num(r.week.km), unit: 'km', sub: plural(r.week.trips, '次行程', '次行程') },
      { label: '本月', value: num(r.month.km), unit: 'km', sub: r.month.spent > 0 ? `加油花费 ${brl(r.month.spent)}` : '无加油记录' },
      { label: '日均', value: r.kmPerDay30 != null ? num(r.kmPerDay30) : '--', unit: r.kmPerDay30 != null ? 'km' : '', sub: '30 天平均' },
    ],
    usage: [
      usageRow('最近 7 天', r.week),
      usageRow('本月', r.month),
      usageRow('全部', r.total, `行程与行驶时间：面板中保存的最近 ${r.retentionDays} 天数据。`),
    ],
    current,
    gasoline: side(r.gasoline),
    ethanol: side(r.ethanol),
    verdict: verdict.join(' '),
    // Para o script da página (preços do posto e gráfico): só números
    data: JSON.stringify({
      ratio: r.ratio, gKmPerL: r.gasoline.kmPerL, eKmPerL: r.ethanol.kmPerL,
      gPrice: r.gasoline.lastPricePerL, ePrice: r.ethanol.lastPricePerL,
      chart: r.chart.slice(-12).map((p) => ({ label: `${DAY.format(new Date(p.from))}–${DAY.format(new Date(p.to))}`, kmPerL: Math.round(p.kmPerL * 10) / 10, fuel: p.fuel })),
    }),
    hasChart: r.chart.length > 0,
  };
}
