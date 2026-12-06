import { hourInfo } from './calendar';
import { exportPrice, importPrice } from './tariffs';
import { HOURS_PER_YEAR, type HourlyFlows, type Inputs } from './types';

export interface YearSimulation {
  flows: HourlyFlows;
  importPrices: Float64Array;
  exportPrices: Float64Array;
  /** Cost with no PV/battery (DKK) */
  baselineCost: number;
  /** Net cost with the chosen technologies (import cost − export revenue) */
  scenarioCost: number;
  hoursAtGridLimit: number;
  peakImportKW: number;
}

/**
 * Hour-by-hour energy balance for one year.
 * Battery dispatch: self-consumption first (store surplus PV, cover deficit).
 * With grid arbitrage on, a simple daily heuristic also charges from the grid in the
 * cheapest hours and only discharges when the price beats the charge cost after losses.
 */
export function simulateYear(inputs: Inputs, year = 1): YearSimulation {
  const { consumption, pvPerKWp, spot, tariffs, pv, battery, investment } = inputs;
  const baselineLoad = inputs.baselineConsumption ?? consumption;
  const n = HOURS_PER_YEAR;
  const flows: HourlyFlows = {
    gridImport: new Float64Array(n),
    gridExport: new Float64Array(n),
    pvProduction: new Float64Array(n),
    selfConsumed: new Float64Array(n),
    batteryCharge: new Float64Array(n),
    batteryDischarge: new Float64Array(n),
    soc: new Float64Array(n),
  };
  const importPrices = new Float64Array(n);
  const exportPrices = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    importPrices[i] = importPrice(tariffs, spot[i], i, year, investment.priceEscalation);
    exportPrices[i] = exportPrice(tariffs, spot[i], year, investment.priceEscalation);
  }

  const pvFactor = pv.enabled ? pv.kWp * Math.pow(1 - pv.degradation, year - 1) : 0;
  const hasBattery = battery.enabled && battery.capacityKWh > 0 && battery.powerKW > 0;
  const cap = hasBattery ? battery.capacityKWh : 0;
  const pmax = hasBattery ? battery.powerKW : 0;
  const etaOneWay = Math.sqrt(Math.min(1, Math.max(0.01, battery.roundTripEfficiency)));

  // Per-day thresholds for arbitrage
  const cheapThreshold = new Float64Array(365);
  const dayMax = new Float64Array(365);
  // Hours where selling stored energy beats what it cost to charge (the day's top export prices)
  const sellHour = new Uint8Array(n);
  const sellSlots = pmax > 0 ? Math.ceil(cap / pmax) + 1 : 0;
  for (let d = 0; d < 365; d++) {
    const day = Array.from(importPrices.subarray(d * 24, d * 24 + 24)).sort((a, b) => a - b);
    cheapThreshold[d] = day[5]; // 6 cheapest hours
    if (hasBattery && battery.gridExport) {
      const hours = Array.from({ length: 24 }, (_, k) => d * 24 + k).sort((a, b) => exportPrices[b] - exportPrices[a]);
      const chargeCost = battery.gridArbitrage ? cheapThreshold[d] : 0;
      for (const h of hours.slice(0, sellSlots)) {
        if (exportPrices[h] * battery.roundTripEfficiency > chargeCost) sellHour[h] = 1;
      }
    }
    // The best price a stored kWh can fetch today: avoided import or (if allowed) a sale
    let best = day[23];
    if (battery.gridExport) for (let k = 0; k < 24; k++) best = Math.max(best, exportPrices[d * 24 + k]);
    dayMax[d] = best;
  }

  let soc = cap * 0.5;
  let baselineCost = 0;
  let scenarioCost = 0;
  let hoursAtGridLimit = 0;
  let peakImportKW = 0;

  for (let i = 0; i < n; i++) {
    const load = consumption[i];
    const prod = (pvPerKWp[i] ?? 0) * pvFactor;
    flows.pvProduction[i] = prod;
    baselineCost += baselineLoad[i] * importPrices[i];

    const direct = Math.min(load, prod);
    let surplus = prod - direct;
    let deficit = load - direct;
    let charge = 0; // energy into battery (from source side)
    let discharge = 0; // energy delivered by battery
    let gridCharge = 0;

    if (hasBattery) {
      const d = hourInfo(i).dayOfYear;
      const arbitrageOk = battery.gridArbitrage;
      const isCheap = arbitrageOk && importPrices[i] <= cheapThreshold[d] && importPrices[i] < dayMax[d] * battery.roundTripEfficiency;

      if (surplus > 0) {
        charge = Math.min(surplus, pmax, (cap - soc) / etaOneWay);
        soc += charge * etaOneWay;
        surplus -= charge;
      }
      if (deficit > 0 && !isCheap) {
        discharge = Math.min(deficit, pmax, soc * etaOneWay);
        soc -= discharge / etaOneWay;
        deficit -= discharge;
      }
      if (isCheap) {
        const headroom = Math.max(0, tariffs.gridConnectionKW - deficit);
        gridCharge = Math.min(pmax - charge, (cap - soc) / etaOneWay, headroom);
        if (gridCharge > 0) soc += gridCharge * etaOneWay;
        else gridCharge = 0;
      }
    }

    // Sell stored energy at the day's price peaks
    let batteryExport = 0;
    if (hasBattery && sellHour[i] && surplus <= 0) {
      batteryExport = Math.min(pmax - discharge, soc * etaOneWay, tariffs.gridConnectionKW);
      if (batteryExport > 0) {
        soc -= batteryExport / etaOneWay;
        discharge += batteryExport;
      } else batteryExport = 0;
    }

    // Curtail export when it would cost money (negative prices) or exceeds the grid connection
    const exported = (exportPrices[i] > 0 ? Math.min(surplus, tariffs.gridConnectionKW) : 0) + batteryExport;
    const imported = deficit + gridCharge;
    if (imported > tariffs.gridConnectionKW + 1e-9) hoursAtGridLimit++;
    if (imported > peakImportKW) peakImportKW = imported;

    flows.selfConsumed[i] = direct + charge; // PV used locally: directly or stored in the battery
    flows.batteryCharge[i] = charge + gridCharge;
    flows.batteryDischarge[i] = discharge;
    flows.gridImport[i] = imported;
    flows.gridExport[i] = exported;
    flows.soc[i] = soc;

    scenarioCost += imported * importPrices[i] - exported * exportPrices[i];
  }

  return { flows, importPrices, exportPrices, baselineCost, scenarioCost, hoursAtGridLimit, peakImportKW };
}
