import { hourInfo } from './calendar';
import type { BatteryConfig, CarConfig, HourlySeries } from './types';

export interface ConsumptionRow {
  /** Month 0–11, or -1 for the whole year */
  month: number;
  house: number;
  cars: number;
  perCar: number[];
  total: number;
}

/** House and car consumption per month and for the year; car energy is split by each car's km. */
export function consumptionBreakdown(house: HourlySeries, ev: HourlySeries, cars: CarConfig[]): { year: ConsumptionRow; months: ConsumptionRow[] } {
  const km = cars.reduce((a, c) => a + Math.max(0, c.annualKm || 0), 0);
  const shares = cars.map((c) => (km > 0 ? Math.max(0, c.annualKm || 0) / km : 1 / Math.max(1, cars.length)));
  const months: ConsumptionRow[] = Array.from({ length: 12 }, (_, m) => ({ month: m, house: 0, cars: 0, perCar: shares.map(() => 0), total: 0 }));
  for (let i = 0; i < house.length; i++) {
    const r = months[hourInfo(i).month];
    r.house += house[i];
    r.cars += ev[i] ?? 0;
  }
  const year: ConsumptionRow = { month: -1, house: 0, cars: 0, perCar: shares.map(() => 0), total: 0 };
  for (const r of months) {
    r.perCar = shares.map((s) => r.cars * s);
    r.total = r.house + r.cars;
    year.house += r.house;
    year.cars += r.cars;
    year.total += r.total;
  }
  year.perCar = shares.map((s) => year.cars * s);
  return { year, months };
}

export interface WeekRow {
  /** Week 1–52 (day 365 is counted in week 52) */
  week: number;
  /** Solar production, kWh */
  pvKWh: number;
  /** Average spot price, DKK/kWh excl. VAT */
  avgSpot: number;
  /** Average price paid per kWh incl. tariffs, taxes and VAT */
  avgImport: number;
  /** Average daily gap between the most and least expensive hour, incl. tariffs and VAT */
  avgDailySpread: number;
}

/** Solar production and prices per week of year 1. */
export function weeklyStats(pv: HourlySeries, spot: HourlySeries, importPrices: HourlySeries): WeekRow[] {
  const rows: WeekRow[] = Array.from({ length: 52 }, (_, w) => ({ week: w + 1, pvKWh: 0, avgSpot: 0, avgImport: 0, avgDailySpread: 0 }));
  const hours = new Array(52).fill(0);
  const days = new Array(52).fill(0);
  for (let d = 0; d < 365; d++) {
    const w = Math.min(51, Math.floor(d / 7));
    let lo = Infinity;
    let hi = -Infinity;
    for (let h = d * 24; h < d * 24 + 24; h++) {
      rows[w].pvKWh += pv[h] ?? 0;
      rows[w].avgSpot += spot[h];
      rows[w].avgImport += importPrices[h];
      lo = Math.min(lo, importPrices[h]);
      hi = Math.max(hi, importPrices[h]);
      hours[w]++;
    }
    rows[w].avgDailySpread += hi - lo;
    days[w]++;
  }
  for (let w = 0; w < 52; w++) {
    rows[w].avgSpot /= hours[w];
    rows[w].avgImport /= hours[w];
    rows[w].avgDailySpread /= days[w];
  }
  return rows;
}

export interface PotentialRow {
  /** Month 0–11, or -1 for the whole year */
  month: number;
  /** Average daily gap between the most and least expensive hour, DKK/kWh */
  avgSpread: number;
  /** Price gap × full battery each day: what a battery could save if the house always used enough power */
  theoretical: number;
  /** Saving when the battery can only cover the house's own load in expensive hours, within its kW limit */
  withLoadLimit: number;
  /** House load in each day's 4 most expensive hours, kWh per day on average */
  peakLoadPerDay: number;
  /** Energy the battery could move per day on average with the load limit, kWh */
  shiftedPerDay: number;
}

/**
 * Best-case daily battery arbitrage (perfect foresight, one cycle a day, never selling to the grid).
 * Each day the battery charges in the cheapest hours and discharges into the most expensive ones,
 * but only as much as the house actually uses in those hours, and never faster than `powerKW`.
 */
export function savingPotential(house: HourlySeries, importPrices: HourlySeries, battery: Pick<BatteryConfig, 'capacityKWh' | 'powerKW' | 'roundTripEfficiency'>): { year: PotentialRow; months: PotentialRow[] } {
  const eta = Math.min(1, Math.max(0.01, battery.roundTripEfficiency));
  const cap = Math.max(0, battery.capacityKWh);
  const pmax = Math.max(0, battery.powerKW);
  const months: PotentialRow[] = Array.from({ length: 12 }, (_, m) => ({ month: m, avgSpread: 0, theoretical: 0, withLoadLimit: 0, peakLoadPerDay: 0, shiftedPerDay: 0 }));
  const daysIn = new Array(12).fill(0);

  for (let d = 0; d < 365; d++) {
    const idx = Array.from({ length: 24 }, (_, k) => d * 24 + k);
    const byPrice = [...idx].sort((a, b) => importPrices[a] - importPrices[b]);
    const cheapest = importPrices[byPrice[0]];
    const dearest = importPrices[byPrice[23]];
    const row = months[hourInfo(d * 24).month];
    daysIn[row.month]++;
    row.avgSpread += dearest - cheapest;
    row.peakLoadPerDay += byPrice.slice(20).reduce((a, h) => a + house[h], 0);

    // Unlimited load: a full battery's worth delivered at the dearest hour(s), charged at the cheapest
    row.theoretical += dailyGain(byPrice, importPrices, () => pmax, pmax, cap, eta).gain;
    // Real load: discharge limited by what the house uses each hour
    const real = dailyGain(byPrice, importPrices, (h) => Math.min(pmax, house[h]), pmax, cap, eta);
    row.withLoadLimit += real.gain;
    row.shiftedPerDay += real.delivered;
  }
  const year: PotentialRow = { month: -1, avgSpread: 0, theoretical: 0, withLoadLimit: 0, peakLoadPerDay: 0, shiftedPerDay: 0 };
  for (const r of months) {
    const n = daysIn[r.month] || 1;
    year.avgSpread += r.avgSpread / 365;
    year.peakLoadPerDay += r.peakLoadPerDay / 365;
    year.shiftedPerDay += r.shiftedPerDay / 365;
    year.theoretical += r.theoretical;
    year.withLoadLimit += r.withLoadLimit;
    r.avgSpread /= n;
    r.peakLoadPerDay /= n;
    r.shiftedPerDay /= n;
  }
  return { year, months };
}

/**
 * Greedy pairing of the dearest discharge hours with the cheapest charge hours for one day.
 * `dischargeLimit(h)` is the most the battery can deliver in hour h (kWh); charging is limited by `pmax`.
 */
function dailyGain(byPrice: number[], price: HourlySeries, dischargeLimit: (h: number) => number, pmax: number, cap: number, eta: number): { gain: number; delivered: number } {
  let lo = 0;
  let hi = byPrice.length - 1;
  let loLeft = pmax; // grid energy still available to buy in the current cheap hour
  let hiLeft = dischargeLimit(byPrice[hi]);
  let delivered = 0;
  let gain = 0;
  while (lo < hi && delivered < cap - 1e-9) {
    if (hiLeft <= 1e-9) {
      hi--;
      if (hi <= lo) break;
      hiLeft = dischargeLimit(byPrice[hi]);
      continue;
    }
    if (loLeft <= 1e-9) {
      lo++;
      if (lo >= hi) break;
      loLeft = pmax;
      continue;
    }
    const buy = price[byPrice[lo]];
    const sell = price[byPrice[hi]];
    if (sell * eta <= buy) break; // not worth it after losses
    const e = Math.min(hiLeft, loLeft * eta, cap - delivered); // delivered kWh needs e / eta from the grid
    gain += e * sell - (e / eta) * buy;
    delivered += e;
    hiLeft -= e;
    loLeft -= e / eta;
  }
  return { gain, delivered };
}
