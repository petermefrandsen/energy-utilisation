import { hourInfo } from './calendar';
import { exportPrice, importPrice } from './tariffs';
import { HOURS_PER_YEAR, type EvConfig, type GridTariffs, type HourlySeries } from './types';

export interface EvLoad {
  series: HourlySeries;
  annualKWh: number;
  /** Energy that could not be delivered within the plug-in window (charger or grid limit) */
  unmetKWh: number;
  /** Hours where charging was reduced because of the grid connection limit */
  limitedHours: number;
}

/**
 * Energy per km by month relative to the yearly average (heating and cold batteries in winter).
 * Roughly +20 % in Dec–Feb and −15 % in summer, normalised so the year averages 1.
 */
const RAW_SEASON = [1.25, 1.25, 1.15, 1.0, 0.92, 0.88, 0.88, 0.88, 0.92, 1.0, 1.15, 1.25];
const SEASON_MEAN = RAW_SEASON.reduce((a, b) => a + b, 0) / 12;
export const EV_SEASON_FACTORS = RAW_SEASON.map((f) => f / SEASON_MEAN);

/** Total driving per year: the cars' km added up, or `annualKm` when no cars are listed. */
export function evAnnualKm(ev: EvConfig): number {
  return ev.cars && ev.cars.length ? ev.cars.reduce((a, c) => a + Math.max(0, c.annualKm || 0), 0) : ev.annualKm;
}

/**
 * Hourly EV charging load. Each day the car arrives at `arriveHour` and must be charged by
 * `departHour`. Charging power is limited by the charger and by the grid connection minus the
 * household's own load in that hour. Smart charging uses the cheapest hours of the window.
 */
export function evLoadSeries(
  ev: EvConfig,
  baseLoad: HourlySeries,
  tariffs: GridTariffs,
  spot: HourlySeries,
  /** PV production per hour (kWh) when solar panels are part of the scenario */
  pvProduction?: HourlySeries,
): EvLoad {
  const series = new Float64Array(HOURS_PER_YEAR);
  const km = evAnnualKm(ev);
  if (!ev.enabled || km <= 0) return { series, annualKWh: 0, unmetKWh: 0, limitedHours: 0 };

  const eff = Math.min(1, Math.max(0.5, ev.chargingEfficiency || 1));
  const daily = (km * ev.kWhPer100Km) / 100 / 365 / eff;
  const useSolar = !!pvProduction && ev.solarAware;
  // Cost of charging 1 kWh in hour h: solar surplus is worth the export price, the rest costs the import price
  const price = (h: number) => {
    const imp = importPrice(tariffs, spot[h], h, 1, 0);
    if (!useSolar) return imp;
    const surplus = Math.max(0, pvProduction![h] - baseLoad[h]);
    const frac = Math.min(1, surplus / Math.max(0.1, ev.chargerKW));
    return frac * exportPrice(tariffs, spot[h], 1, 0) + (1 - frac) * imp;
  };
  const arrive = ((Math.round(ev.arriveHour) % 24) + 24) % 24;
  const depart = ((Math.round(ev.departHour) % 24) + 24) % 24;
  const windowLen = depart > arrive ? depart - arrive : 24 - arrive + depart;
  let unmet = 0;
  const limited = new Set<number>();

  for (let d = 0; d < 365; d++) {
    const hours: number[] = [];
    if (ev.homeWeekends && hourInfo(d * 24).weekday >= 5) {
      for (let k = 0; k < 24; k++) hours.push(d * 24 + k);
    } else {
      for (let k = 0; k < windowLen; k++) hours.push((d * 24 + arrive + k) % HOURS_PER_YEAR);
    }
    if (ev.smartCharging) {
      const p = new Map(hours.map((h) => [h, price(h)]));
      hours.sort((a, b) => p.get(a)! - p.get(b)!);
    }
    let need = ev.seasonal ? daily * EV_SEASON_FACTORS[hourInfo(d * 24).month] : daily;
    for (const h of hours) {
      if (need <= 1e-9) break;
      const headroom = Math.max(0, tariffs.gridConnectionKW - baseLoad[h] - series[h]);
      const p = Math.min(ev.chargerKW, headroom, need);
      if (headroom < ev.chargerKW && p < need) limited.add(h);
      if (p > 0) {
        series[h] += p;
        need -= p;
      }
    }
    unmet += Math.max(0, need);
  }
  const annualKWh = series.reduce((a, b) => a + b, 0);
  return { series, annualKWh, unmetKWh: unmet, limitedHours: limited.size };
}
