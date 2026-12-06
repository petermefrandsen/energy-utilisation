import { hourInfo } from './calendar';
import { HOURS_PER_YEAR, type HourlySeries } from './types';

/** Small deterministic PRNG (mulberry32) so sample data is identical on every load. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normal(r: () => number): number {
  const u = Math.max(r(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
}

export function scaleToTotal(s: HourlySeries, total: number): HourlySeries {
  const sum = s.reduce((a, b) => a + b, 0);
  const out = new Float64Array(s.length);
  if (sum <= 0) return out;
  for (let i = 0; i < s.length; i++) out[i] = (s[i] * total) / sum;
  return out;
}

/** Synthetic Danish household consumption, scaled to `annualKWh`. */
export function sampleConsumption(annualKWh = 4000, seed = 1): HourlySeries {
  const r = rng(seed);
  const s = new Float64Array(HOURS_PER_YEAR);
  const daily = [0.45, 0.4, 0.38, 0.37, 0.38, 0.45, 0.75, 1.0, 0.85, 0.7, 0.65, 0.7, 0.75, 0.7, 0.7, 0.8, 1.05, 1.45, 1.6, 1.45, 1.25, 1.05, 0.8, 0.6];
  for (let i = 0; i < HOURS_PER_YEAR; i++) {
    const { dayOfYear, hourOfDay, weekday } = hourInfo(i);
    const seasonal = 1 + 0.25 * Math.cos((2 * Math.PI * (dayOfYear - 15)) / 365);
    const weekend = weekday >= 5 && hourOfDay >= 9 && hourOfDay <= 16 ? 1.25 : 1;
    const noise = Math.max(0.3, 1 + 0.25 * normal(r));
    s[i] = daily[hourOfDay] * seasonal * weekend * noise;
  }
  return scaleToTotal(s, annualKWh);
}

/** Synthetic PV yield per kWp for ~56°N (Denmark), south-facing, ~`annualYield` kWh/kWp/year. */
export function samplePvPerKWp(annualYield = 950, seed = 2): HourlySeries {
  const r = rng(seed);
  const lat = (56 * Math.PI) / 180;
  const s = new Float64Array(HOURS_PER_YEAR);
  let cloud = 0.5;
  for (let day = 0; day < 365; day++) {
    // Cloudiness: AR(1) process, cloudier in winter
    const winterness = 0.5 + 0.5 * Math.cos((2 * Math.PI * (day - 15)) / 365);
    cloud = 0.6 * cloud + 0.4 * Math.min(1, Math.max(0, 0.35 + 0.35 * winterness + 0.3 * normal(r)));
    const decl = ((23.44 * Math.PI) / 180) * Math.sin((2 * Math.PI * (284 + day + 1)) / 365);
    for (let h = 0; h < 24; h++) {
      // Local clock (CET) vs solar time at ~11°E: solar noon ≈ 12:16 winter. Ignore DST.
      const solarHour = h + 0.5 - 0.27;
      const hourAngle = ((solarHour - 12) * 15 * Math.PI) / 180;
      const sinEl = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(hourAngle);
      const irr = sinEl > 0 ? Math.pow(sinEl, 1.15) : 0;
      const hourCloud = Math.min(1, Math.max(0, cloud + 0.1 * normal(r)));
      s[day * 24 + h] = irr * (1 - 0.75 * hourCloud);
    }
  }
  return scaleToTotal(s, annualYield);
}

/** Synthetic DK spot price, DKK/kWh excl. VAT, averaging ~`meanPrice`. */
export function sampleSpot(meanPrice = 0.6, seed = 3): HourlySeries {
  const r = rng(seed);
  const s = new Float64Array(HOURS_PER_YEAR);
  const shape = [0.8, 0.75, 0.72, 0.72, 0.75, 0.85, 1.05, 1.25, 1.25, 1.1, 1.0, 0.95, 0.9, 0.88, 0.9, 1.0, 1.15, 1.4, 1.45, 1.3, 1.15, 1.0, 0.92, 0.85];
  let level = 1;
  for (let day = 0; day < 365; day++) {
    level = 0.7 * level + 0.3 * Math.max(0.2, 1 + 0.45 * normal(r));
    const winterness = 0.5 + 0.5 * Math.cos((2 * Math.PI * (day - 15)) / 365);
    const seasonal = 0.8 + 0.4 * winterness;
    const { weekday } = hourInfo(day * 24);
    const weekend = weekday >= 5 ? 0.85 : 1;
    for (let h = 0; h < 24; h++) {
      // Midday solar dip, strongest in summer; can go negative on sunny low-demand days
      const solarDip = h >= 10 && h <= 15 ? (1 - winterness) * 0.55 * (0.5 + r()) : 0;
      let p = (shape[h] - solarDip) * seasonal * weekend * level + 0.06 * normal(r);
      if (p < -0.1) p = -0.1;
      s[day * 24 + h] = p;
    }
  }
  const mean = s.reduce((a, b) => a + b, 0) / HOURS_PER_YEAR;
  for (let i = 0; i < HOURS_PER_YEAR; i++) s[i] = (s[i] * meanPrice) / mean;
  return s;
}

export type ExtraLoadProfile = 'night' | 'flat' | 'heating' | 'daytime' | 'evening';

export interface ExtraLoad {
  id: string;
  name: string;
  annualKWh: number;
  profile: ExtraLoadProfile;
}

/** Build an hourly profile for an additional load estimate (EV, heat pump, …). */
export function extraLoadSeries(load: ExtraLoad): HourlySeries {
  const s = new Float64Array(HOURS_PER_YEAR);
  for (let i = 0; i < HOURS_PER_YEAR; i++) {
    const { dayOfYear, hourOfDay } = hourInfo(i);
    let v = 0;
    switch (load.profile) {
      case 'night':
        v = hourOfDay >= 22 || hourOfDay < 6 ? 1 : 0;
        break;
      case 'daytime':
        v = hourOfDay >= 9 && hourOfDay < 16 ? 1 : 0;
        break;
      case 'evening':
        v = hourOfDay >= 16 && hourOfDay < 22 ? 1 : 0;
        break;
      case 'heating': {
        // Heating-degree-like seasonal weight, slightly more in morning/evening
        const temp = 8 - 9 * Math.cos((2 * Math.PI * (dayOfYear - 20)) / 365);
        const hdd = Math.max(0, 17 - temp);
        const diurnal = hourOfDay >= 5 && hourOfDay < 9 ? 1.2 : hourOfDay >= 16 && hourOfDay < 22 ? 1.1 : 0.9;
        v = hdd * diurnal;
        break;
      }
      default:
        v = 1;
    }
    s[i] = v;
  }
  return scaleToTotal(s, load.annualKWh);
}
