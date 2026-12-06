import { describe, expect, it } from 'vitest';
import { analyse, irr, npv, paybackYear } from './finance';
import { parseCsv, parseNumber, toHourlySeries, guessValueColumn, splitEvCharging } from './csv';
import { sampleConsumption, samplePvPerKWp, sampleSpot } from './sampleData';
import { DEFAULT_TARIFFS } from './tariffs';
import { HOURS_PER_YEAR, type Inputs } from './types';

const base = (): Inputs => ({
  consumption: sampleConsumption(4000),
  pvPerKWp: samplePvPerKWp(950),
  spot: sampleSpot(0.6),
  tariffs: DEFAULT_TARIFFS,
  pv: { enabled: true, kWp: 6, degradation: 0.005 },
  battery: { enabled: true, capacityKWh: 10, powerKW: 5, roundTripEfficiency: 0.9, gridArbitrage: false },
  investment: {
    pvCostPerKWp: 8000,
    batteryCostPerKWh: 4500,
    fixedInstallCost: 10000,
    yearlyOandM: 500,
    inverterReplacementCost: 12000,
    inverterReplacementYear: 13,
    lifetimeYears: 25,
    discountRate: 0.04,
    priceEscalation: 0.02,
  },
});

describe('sample data', () => {
  it('scales to the requested totals', () => {
    const c = sampleConsumption(4000);
    expect(c.length).toBe(HOURS_PER_YEAR);
    expect(c.reduce((a, b) => a + b, 0)).toBeCloseTo(4000, 3);
    expect(samplePvPerKWp(950).reduce((a, b) => a + b, 0)).toBeCloseTo(950, 3);
  });
});

describe('finance helpers', () => {
  it('computes NPV and IRR', () => {
    expect(npv(0.1, [-100, 110])).toBeCloseTo(0, 6);
    expect(irr([-100, 110])!).toBeCloseTo(0.1, 4);
    expect(paybackYear([-100, -50, 0, 50])).toBeCloseTo(2, 6);
    expect(paybackYear([-100, -50, 25])).toBeCloseTo(1 + 50 / 75, 6);
  });
});

describe('analyse', () => {
  it('conserves energy', () => {
    const r = analyse(base());
    const f = r.flows;
    for (let i = 0; i < HOURS_PER_YEAR; i += 97) {
      const supply = f.pvProduction[i] + f.gridImport[i] + f.batteryDischarge[i];
      const demand = base().consumption[i] + f.gridExport[i] + f.batteryCharge[i];
      const curtailed = f.pvProduction[i] - f.selfConsumed[i] - f.gridExport[i];
      expect(supply - demand - Math.max(0, curtailed)).toBeCloseTo(0, 6);
    }
  });

  it('PV + battery beats no investment on yearly cost and has a payback', () => {
    const r = analyse(base());
    expect(r.scenarioYearCost).toBeLessThan(r.baselineYearCost);
    expect(r.selfConsumptionRatio).toBeGreaterThan(0.3);
    expect(r.selfConsumptionRatio).toBeLessThanOrEqual(1);
    expect(r.cashflows.length).toBe(26);
  });

  it('battery raises self-consumption', () => {
    const noBat = base();
    noBat.battery.enabled = false;
    expect(analyse(base()).selfConsumptionRatio).toBeGreaterThan(analyse(noBat).selfConsumptionRatio);
  });

  it('with nothing enabled there is no capex and no savings', () => {
    const i = base();
    i.pv.enabled = false;
    i.battery.enabled = false;
    const r = analyse(i);
    expect(r.capex).toBe(0);
    expect(r.yearOneSavings).toBeCloseTo(0, 6);
  });
});

describe('csv', () => {
  it('parses Danish numbers', () => {
    expect(parseNumber('0,123', ';')).toBeCloseTo(0.123);
    expect(parseNumber('1.234,5', ';')).toBeCloseTo(1234.5);
    expect(parseNumber('1234.5', ',')).toBeCloseTo(1234.5);
    expect(parseNumber('01-01-2024 00:00:00', ';')).toBeNull();
  });

  it('reads an Eloverblik-style export', () => {
    const rows = ['Fra_dato;Til_dato;Mængde;Måleenhed;Kvalitet;Type'];
    for (let h = 0; h < 48; h++) rows.push(`0${1 + Math.floor(h / 24)}-01-2024 ${String(h % 24).padStart(2, '0')}:00:00;x;0,5;KWH;Målt;Tidsserie`);
    const csv = parseCsv(rows.join('\n'));
    const col = guessValueColumn(csv);
    expect(csv.headers[col]).toBe('Mængde');
    const { series, warnings } = toHourlySeries(csv, col, 'sum');
    expect(series[30]).toBeCloseTo(0.5);
    expect(warnings[0]).toMatch(/latest 12 months/);
  });

  it('uses the latest 12 months of a multi-year export on calendar hours', () => {
    const rows = ['Metering_point_ID;From_date;To_date;Volume;Measuring_unit'];
    const start = Date.UTC(2023, 0, 1);
    for (let h = 0; h < 8760 * 2 + 24; h++) {
      const d = new Date(start + h * 3600_000);
      const p = (x: number) => String(x).padStart(2, '0');
      const ts = `${p(d.getUTCDate())}-${p(d.getUTCMonth() + 1)}-${d.getUTCFullYear()} ${p(d.getUTCHours())}:00:00`;
      // value = year marker so we can see which year was used
      rows.push(`\t571000000000000000;${ts};${ts};${d.getUTCFullYear() === 2023 ? '1,0' : '2,0'};KWH`);
    }
    const csv = parseCsv(rows.join('\n'));
    const col = guessValueColumn(csv);
    expect(csv.headers[col]).toBe('Volume');
    const { series } = toHourlySeries(csv, col, 'sum');
    expect(series[24 * 100]).toBeCloseTo(2); // April = 2024
  });

  it('splits car charging from measured consumption', () => {
    const s = new Float64Array(8760).fill(0.4);
    s[22] = 11.4;
    const r = splitEvCharging(s);
    expect(r.evKWh).toBeCloseTo(11);
    expect(r.house[22]).toBeCloseTo(0.4);
  });
});

import { evLoadSeries } from './ev';

describe('EV charging', () => {
  const ev = { enabled: true, annualKm: 15000, kWhPer100Km: 18, chargerKW: 11, arriveHour: 17, departHour: 7, smartCharging: true, solarAware: true, chargingEfficiency: 1 };
  const spot = sampleSpot(0.6);

  it('delivers the yearly energy within the plug-in window', () => {
    const base = sampleConsumption(4000);
    const r = evLoadSeries(ev, base, DEFAULT_TARIFFS, spot);
    expect(r.annualKWh).toBeCloseTo(2700, 0);
    expect(r.unmetKWh).toBeCloseTo(0, 6);
    for (let i = 0; i < HOURS_PER_YEAR; i++) {
      const h = i % 24;
      if (r.series[i] > 0) expect(h >= 17 || h < 7).toBe(true);
    }
  });

  it('respects the grid connection limit', () => {
    const base = new Float64Array(HOURS_PER_YEAR).fill(15);
    const r = evLoadSeries(ev, base, { ...DEFAULT_TARIFFS, gridConnectionKW: 17.3 }, spot);
    for (let i = 0; i < HOURS_PER_YEAR; i++) expect(base[i] + r.series[i]).toBeLessThanOrEqual(17.3 + 1e-9);
    expect(r.limitedHours).toBeGreaterThan(0);
  });

  it('smart charging is cheaper than immediate charging', () => {
    const house = sampleConsumption(4000);
    const cost = (series: Float64Array) => {
      const i0 = { ...base(), consumption: series };
      i0.pv.enabled = false;
      i0.battery.enabled = false;
      return analyse(i0).baselineYearCost;
    };
    const smart = evLoadSeries(ev, house, DEFAULT_TARIFFS, spot).series;
    const dumb = evLoadSeries({ ...ev, smartCharging: false }, house, DEFAULT_TARIFFS, spot).series;
    const add = (s: Float64Array) => house.map((v, i) => v + s[i]);
    expect(cost(add(smart))).toBeLessThan(cost(add(dumb)));
  });
});

describe('solar-aware EV charging', () => {
  it('uses more solar and saves more when the car is home in daytime', () => {
    const ev = { enabled: true, annualKm: 20000, kWhPer100Km: 14, chargerKW: 11, arriveHour: 8, departHour: 8, smartCharging: true, solarAware: false, chargingEfficiency: 0.9 };
    const plain = analyse({ ...base(), ev });
    const aware = analyse({ ...base(), ev: { ...ev, solarAware: true } });
    expect(aware.ev!.annualKWh).toBeCloseTo(20000 * 0.14 / 0.9, 0);
    expect(aware.ev!.fromSolarKWh).toBeGreaterThan(plain.ev!.fromSolarKWh);
    expect(aware.yearOneSavings).toBeGreaterThan(plain.yearOneSavings);
  });
});

describe('battery replacement', () => {
  it('adds a replacement cost at the end of battery life', () => {
    const i = base();
    i.investment.batteryLifetimeYears = 15;
    i.investment.batteryReplacementShare = 0.5;
    const r = analyse(i);
    const without = analyse(base());
    expect(r.cashflows[15].costs - without.cashflows[15].costs).toBeCloseTo(10 * 4500 * 0.5, 6);
  });
});

import { gridTariffAt } from './tariffs';

describe('tariff model change', () => {
  // 15 Jan 03:00 (winter night) and 15 Jan 18:00 (winter peak), 15 Jul 18:00 (summer peak)
  const winterNight = 14 * 24 + 3;
  const winterPeak = 14 * 24 + 18;
  const summerPeak = 195 * 24 + 18;
  it('applies Tarifmodel 3.5 factors to winter night and peak from the given year only', () => {
    const t = DEFAULT_TARIFFS;
    expect(gridTariffAt(t, winterNight, 1)).toBeCloseTo(t.winter.low);
    expect(gridTariffAt(t, winterNight, 2)).toBeCloseTo(t.winter.low * 1.25);
    expect(gridTariffAt(t, winterPeak, 2)).toBeCloseTo(t.winter.peak * 0.85);
    expect(gridTariffAt(t, summerPeak, 2)).toBeCloseTo(t.summer.peak);
    const off = { ...t, nextModel: { ...t.nextModel!, enabled: false } };
    expect(gridTariffAt(off, winterPeak, 5)).toBeCloseTo(t.winter.peak);
  });
});
