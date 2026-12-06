import { MONTH_LABELS, hourInfo } from './calendar';
import { simulateYear } from './simulate';
import { evAnnualKm, evLoadSeries } from './ev';
import type { CashflowRow, EvSummary, Inputs, MonthlyRow, Result } from './types';

/** Add EV charging to the loads: scheduled without solar for the baseline, with solar for the scenario. */
function withEv(raw: Inputs): { inputs: Inputs; ev: EvSummary | null; evSeries: Float64Array | null } {
  const ev = raw.ev;
  if (!ev || !ev.enabled || evAnnualKm(ev) <= 0) return { inputs: { ...raw, houseConsumption: raw.consumption }, ev: null, evSeries: null };
  const house = raw.consumption;
  const n = house.length;
  const base = evLoadSeries(ev, house, raw.tariffs, raw.spot);
  let scen = base;
  let pvProd: Float64Array | null = null;
  if (raw.pv.enabled && raw.pv.kWp > 0) {
    pvProd = new Float64Array(n);
    for (let i = 0; i < n; i++) pvProd[i] = raw.pvPerKWp[i] * raw.pv.kWp;
    if (ev.solarAware && ev.smartCharging) scen = evLoadSeries(ev, house, raw.tariffs, raw.spot, pvProd);
  }
  const baselineConsumption = new Float64Array(n);
  const consumption = new Float64Array(n);
  let fromSolar = 0;
  for (let i = 0; i < n; i++) {
    baselineConsumption[i] = house[i] + base.series[i];
    consumption[i] = house[i] + scen.series[i];
    if (pvProd) fromSolar += Math.min(scen.series[i], Math.max(0, pvProd[i] - house[i]));
  }
  return {
    inputs: { ...raw, consumption, baselineConsumption, houseConsumption: house },
    ev: { annualKWh: scen.annualKWh, unmetKWh: scen.unmetKWh, limitedHours: scen.limitedHours, fromSolarKWh: fromSolar, fromBatteryKWh: 0 },
    evSeries: scen.series,
  };
}

const sum = (a: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i];
  return s;
};

export function capex(inputs: Inputs): number {
  const { pv, battery, investment } = inputs;
  const pvCost = pv.enabled ? pv.kWp * investment.pvCostPerKWp : 0;
  const batCost = battery.enabled ? battery.capacityKWh * investment.batteryCostPerKWh : 0;
  const any = pvCost > 0 || batCost > 0;
  return pvCost + batCost + (any ? investment.fixedInstallCost : 0);
}

export function npv(rate: number, flows: number[]): number {
  return flows.reduce((acc, f, t) => acc + f / Math.pow(1 + rate, t), 0);
}

/** IRR by bisection; null when the cash flows never turn positive. */
export function irr(flows: number[]): number | null {
  let lo = -0.99;
  let hi = 1;
  const fLo = npv(lo, flows);
  const fHi = npv(hi, flows);
  if (Number.isNaN(fLo) || Number.isNaN(fHi) || fLo * fHi > 0) return null;
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2;
    const f = npv(mid, flows);
    if (Math.abs(f) < 1e-6) return mid;
    if (f * fLo > 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Year (fractional, interpolated) when cumulative cash flow crosses zero. */
export function paybackYear(cumulative: number[]): number | null {
  for (let t = 1; t < cumulative.length; t++) {
    if (cumulative[t] >= 0 && cumulative[t - 1] < 0) {
      const frac = -cumulative[t - 1] / (cumulative[t] - cumulative[t - 1]);
      return t - 1 + frac;
    }
  }
  return null;
}

export function analyse(raw: Inputs): Result {
  const { inputs, ev, evSeries } = withEv(raw);
  const { investment } = inputs;
  const baselineLoad = inputs.baselineConsumption ?? inputs.consumption;
  const years = Math.max(1, Math.round(investment.lifetimeYears));
  const capexValue = capex(inputs);

  const first = simulateYear(inputs, 1);
  const f = first.flows;
  if (ev && evSeries) {
    let fromBattery = 0;
    const house = inputs.houseConsumption ?? inputs.consumption;
    for (let i = 0; i < evSeries.length; i++) {
      // The battery covers the house first; anything beyond the house's remaining need went to the cars
      const houseNeed = Math.max(0, house[i] - f.pvProduction[i]);
      if (evSeries[i] > 0) fromBattery += Math.max(0, f.batteryDischarge[i] - houseNeed);
    }
    ev.fromBatteryKWh = fromBattery;
  }

  const monthly: MonthlyRow[] = MONTH_LABELS.map((_, m) => ({
    month: m,
    consumption: 0,
    pvProduction: 0,
    gridImport: 0,
    gridExport: 0,
    baselineCost: 0,
    scenarioCost: 0,
  }));
  for (let i = 0; i < f.gridImport.length; i++) {
    const row = monthly[hourInfo(i).month];
    row.consumption += inputs.consumption[i];
    row.pvProduction += f.pvProduction[i];
    row.gridImport += f.gridImport[i];
    row.gridExport += f.gridExport[i];
    row.baselineCost += baselineLoad[i] * first.importPrices[i];
    row.scenarioCost += f.gridImport[i] * first.importPrices[i] - f.gridExport[i] * first.exportPrices[i];
  }

  const flows: number[] = [-capexValue];
  const cashflows: CashflowRow[] = [
    { year: 0, savings: 0, costs: capexValue, net: -capexValue, cumulative: -capexValue, discountedCumulative: -capexValue },
  ];
  let cumulative = -capexValue;
  let discCumulative = -capexValue;
  const anyTech = capexValue > 0;
  for (let y = 1; y <= years; y++) {
    const sim = y === 1 ? first : simulateYear(inputs, y);
    const savings = sim.baselineCost - sim.scenarioCost;
    let costs = anyTech ? investment.yearlyOandM * Math.pow(1 + investment.priceEscalation, y - 1) : 0;
    if (inputs.pv.enabled && inputs.pv.kWp > 0) costs += inputs.tariffs.exportYearlyFees;
    const batLife = investment.batteryLifetimeYears ?? 0;
    if (inputs.battery.enabled && batLife > 0 && y % batLife === 0 && y < years) {
      costs += inputs.battery.capacityKWh * investment.batteryCostPerKWh * (investment.batteryReplacementShare ?? 1);
    }
    if (anyTech && inputs.pv.enabled && investment.inverterReplacementYear > 0 && y === investment.inverterReplacementYear) {
      costs += investment.inverterReplacementCost;
    }
    const net = savings - costs;
    cumulative += net;
    discCumulative += net / Math.pow(1 + investment.discountRate, y);
    flows.push(net);
    cashflows.push({ year: y, savings, costs, net, cumulative, discountedCumulative: discCumulative });
  }

  const consumption = sum(inputs.consumption);
  const pvProduction = sum(f.pvProduction);
  const gridExport = sum(f.gridExport);
  const gridImport = sum(f.gridImport);
  const selfConsumed = sum(f.selfConsumed);
  const curtailedKWh = curtailed(f.pvProduction, f.selfConsumed, f.gridExport);

  return {
    ev,
    loads: { house: inputs.houseConsumption ?? inputs.consumption, ev: evSeries ?? new Float64Array(inputs.consumption.length) },
    importPrices: first.importPrices,
    energy: {
      consumption,
      pvProduction,
      selfConsumed,
      gridImport,
      gridExport,
      batteryThroughput: sum(f.batteryDischarge),
      curtailed: curtailedKWh,
      hoursAtGridLimit: first.hoursAtGridLimit,
      peakImportKW: first.peakImportKW,
    },
    selfConsumptionRatio: pvProduction > 0 ? selfConsumed / pvProduction : 0,
    selfSufficiencyRatio: consumption > 0 ? Math.max(0, Math.min(1, 1 - gridImport / consumption)) : 0,
    baselineYearCost: first.baselineCost,
    scenarioYearCost: first.scenarioCost,
    yearOneSavings: first.baselineCost - first.scenarioCost,
    capex: capexValue,
    npv: npv(investment.discountRate, flows),
    irr: anyTech ? irr(flows) : null,
    simplePaybackYears: anyTech ? paybackYear(cashflows.map((c) => c.cumulative)) : null,
    discountedPaybackYears: anyTech ? paybackYear(cashflows.map((c) => c.discountedCumulative)) : null,
    monthly,
    cashflows,
    flows: f,
  };
}

/** PV energy neither used locally nor exported (curtailed at negative prices). */
function curtailed(prod: Float64Array, self: Float64Array, exp: Float64Array): number {
  let c = 0;
  for (let i = 0; i < prod.length; i++) c += Math.max(0, prod[i] - self[i] - exp[i]);
  return c;
}
