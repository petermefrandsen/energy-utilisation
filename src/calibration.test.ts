/// <reference types="node" />
/**
 * Runs the default house case on the bundled real data (public/data, downloaded by `npm run fetch-data`)
 * and logs the key results, so CI output shows whether the model is in a plausible range.
 * Skipped when the data has not been downloaded.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyse, batterySizeScenarios, consumptionBreakdown, sampleConsumption, samplePvPerKWp, sampleSpot, savingPotential, techScenarios, weeklyStats } from './lib/engine';
import { DEFAULT_SETTINGS } from './lib/state.svelte';

const dir = new URL('../public/data/', import.meta.url);
const hasData = existsSync(new URL('index.json', dir));

describe.skipIf(!hasData)('calibration on bundled data', () => {
  it('default house case', () => {
    const manifest = JSON.parse(readFileSync(new URL('index.json', dir), 'utf8'));
    const s = DEFAULT_SETTINGS;
    const pvEntry = manifest.pv.find((e: { angle: number; aspect: number }) => e.angle === s.pvAngle && e.aspect === s.pvAspect) ?? manifest.pv[0];
    const spotEntry = manifest.spot.find((e: { area: string }) => e.area === s.spotArea) ?? manifest.spot[0];
    const load = (f: string) => Float64Array.from(JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as number[]);
    const r = analyse({
      consumption: sampleConsumption(s.consumptionAnnualKWh),
      ev: s.ev,
      pvPerKWp: pvEntry ? load(pvEntry.file) : samplePvPerKWp(s.pvAnnualYield),
      spot: spotEntry ? load(spotEntry.file) : sampleSpot(s.spotMean),
      tariffs: s.tariffs,
      pv: s.pv,
      battery: s.battery,
      investment: s.investment,
    });
    const e = r.energy;
    console.log(
      JSON.stringify(
        {
          pv: pvEntry ? `${pvEntry.angle}°/${pvEntry.aspect}° ${(pvEntry.annual as number).toFixed(0)} kWh/kWp` : 'synthetic',
          spot: spotEntry ? `${spotEntry.area} ${spotEntry.year}` : 'synthetic',
          consumption: Math.round(e.consumption),
          evKWh: Math.round(r.ev?.annualKWh ?? 0),
          evFromSolar: Math.round(r.ev?.fromSolarKWh ?? 0),
          pvProduction: Math.round(e.pvProduction),
          selfConsumed: Math.round(e.selfConsumed),
          gridExport: Math.round(e.gridExport),
          gridImport: Math.round(e.gridImport),
          selfConsumption: r.selfConsumptionRatio.toFixed(3),
          selfSufficiency: r.selfSufficiencyRatio.toFixed(3),
          capex: Math.round(r.capex),
          yearOneSavings: Math.round(r.yearOneSavings),
          npv: Math.round(r.npv),
          payback: r.simplePaybackYears?.toFixed(1),
        },
        null,
        1,
      ),
    );
    expect(e.pvProduction).toBeGreaterThan(0);

    // Technology comparison on each bundled price year
    const lines: string[] = ['year | case | avg spot | savings yr1 | NPV | payback | IRR'];
    for (const entry of manifest.spot.filter((x: { area: string }) => x.area === s.spotArea)) {
      const spot = load(entry.file);
      const base = { consumption: sampleConsumption(s.consumptionAnnualKWh), ev: s.ev, pvPerKWp: pvEntry ? load(pvEntry.file) : samplePvPerKWp(s.pvAnnualYield), spot, tariffs: s.tariffs, pv: s.pv, battery: s.battery, investment: s.investment };
      const scs = techScenarios(base);
      const mx = spot.reduce((a, b) => Math.max(a, b), -Infinity);
      lines.push(`--- ${entry.label ?? entry.year} ${entry.period ?? ''} max spot ${mx.toFixed(2)} DKK/kWh`);
      const sav = (label: string, m: number) => {
        const r = scs.find((x) => x.label === label)!.r.monthly[m];
        return r.baselineCost - r.scenarioCost;
      };
      lines.push(
        'monthly savings solar | battery only | battery on top of solar: ' +
          Array.from({ length: 12 }, (_, m) =>
            [sav('Solar only', m), sav('Battery only', m), sav('Solar + battery', m) - sav('Solar only', m)]
              .map((v) => Math.round(v))
              .join('/'),
          ).join('  '),
      );
      const s1 = scs.find((x) => x.label === 'Solar only')!.r;
      lines.push(`solar only savings by year: y1 ${Math.round(s1.cashflows[1].savings)}, y2 ${Math.round(s1.cashflows[2].savings)}, y3 ${Math.round(s1.cashflows[3].savings)}`);
      for (const sc of scs) {
        lines.push(
          [entry.year, sc.label, (entry.mean as number).toFixed(3), Math.round(sc.r.yearOneSavings), Math.round(sc.r.npv), sc.r.simplePaybackYears?.toFixed(1) ?? '-', sc.r.irr === null ? '-' : (sc.r.irr * 100).toFixed(1) + '%'].join(' | '),
        );
      }
    }
    // Battery size sweep on the default (latest) price period, at two battery prices
    const latest = manifest.spot.filter((x: { area: string }) => x.area === s.spotArea).sort((a: { year: number }, b: { year: number }) => b.year - a.year)[0];
    if (latest) {
      const spot = load(latest.file);
      for (const price of [4000, 3000]) {
        lines.push(`--- battery sizes, ${latest.label ?? latest.year}, ${price} kr/kWh`);
        const base = { consumption: sampleConsumption(s.consumptionAnnualKWh), ev: s.ev, pvPerKWp: pvEntry ? load(pvEntry.file) : samplePvPerKWp(s.pvAnnualYield), spot, tariffs: s.tariffs, pv: s.pv, battery: s.battery, investment: { ...s.investment, batteryCostPerKWh: price } };
        for (const r of batterySizeScenarios(base)) {
          const w = r.withSolar.r;
          const discharge = w.energy.batteryThroughput;
          lines.push(
            [`${r.capacityKWh} kWh`, `alone: yr1 ${Math.round(r.batteryOnly.r.yearOneSavings)} NPV ${Math.round(r.batteryOnly.r.npv)}`, `with solar: yr1 ${Math.round(w.yearOneSavings)} NPV ${Math.round(w.npv)} payback ${w.simplePaybackYears?.toFixed(1)} selfsuff ${(w.selfSufficiencyRatio * 100).toFixed(0)}% discharge ${Math.round(discharge)} toCars ${Math.round(w.ev?.fromBatteryKWh ?? 0)} curtailed ${Math.round(w.energy.curtailed)} export ${Math.round(w.energy.gridExport)}`].join(' | '),
          );
        }
      }
    }
    // New views on the latest period: consumption split, weekly stats, battery saving potential
    if (latest) {
      const spot = load(latest.file);
      const base = { consumption: sampleConsumption(s.consumptionAnnualKWh), ev: s.ev, pvPerKWp: pvEntry ? load(pvEntry.file) : samplePvPerKWp(s.pvAnnualYield), spot, tariffs: s.tariffs, pv: s.pv, battery: s.battery, investment: s.investment };
      const r0 = analyse(base);
      const b = consumptionBreakdown(r0.loads.house, r0.loads.ev, s.ev.cars ?? []);
      lines.push(`--- views, ${latest.label ?? latest.year}`);
      lines.push(`consumption total ${Math.round(b.year.total)} house ${Math.round(b.year.house)} cars ${Math.round(b.year.cars)} per car ${b.year.perCar.map(Math.round).join('/')}`);
      lines.push('monthly house/cars: ' + b.months.map((m) => `${Math.round(m.house)}/${Math.round(m.cars)}`).join(' '));
      const w = weeklyStats(r0.flows.pvProduction, spot, r0.importPrices);
      const top = [...w].sort((a, c) => c.avgImport - a.avgImport);
      lines.push(`weeks: best solar ${Math.round(Math.max(...w.map((x) => x.pvKWh)))} kWh, dearest wk ${top[0].week} ${top[0].avgImport.toFixed(2)}, cheapest wk ${top[51].week} ${top[51].avgImport.toFixed(2)}`);
      const p = savingPotential(r0.loads.house, r0.importPrices, s.battery);
      lines.push(`potential ${s.battery.capacityKWh} kWh/${s.battery.powerKW} kW: avg spread ${p.year.avgSpread.toFixed(2)}, peak-4h house ${p.year.peakLoadPerDay.toFixed(1)} kWh/day, shift ${p.year.shiftedPerDay.toFixed(1)} kWh/day, theoretical ${Math.round(p.year.theoretical)}, load-limited ${Math.round(p.year.withLoadLimit)}`);
      lines.push('potential monthly load-limited: ' + p.months.map((m) => Math.round(m.withLoadLimit)).join(' '));
      for (const cover of [false, true]) {
        const scs = techScenarios({ ...base, battery: { ...s.battery, coverCars: cover } });
        lines.push(`coverCars ${cover}: ` + scs.map((x) => `${x.label} y1 ${Math.round(x.r.yearOneSavings)} NPV ${Math.round(x.r.npv)} toCars ${Math.round(x.r.ev?.fromBatteryKWh ?? 0)}`).join(' | '));
      }
    }
    // Tariff comparison on the latest period: 2026 tariffs (old app defaults) vs 2027 + Tarifmodel 3.5 variants
    if (latest) {
      const spot = load(latest.file);
      const t = s.tariffs;
      const old2026 = { ...t, winter: { low: 0.0615, high: 0.1846, peak: 0.5539 }, summer: { low: 0.0615, high: 0.0923, peak: 0.24 }, energinet: 0.115, electricityTaxNowYears: 2, exportGridTariff: 0.0103, nextModel: { ...t.nextModel!, enabled: false } };
      const variants: [string, typeof t][] = [
        ['2026 tariffs (old)', old2026],
        ['2027 + model 3.0 kept', { ...t, nextModel: { ...t.nextModel!, enabled: false } }],
        ['2027 + model 3.5 (default)', t],
        ['2027 + strong 3.5', { ...t, nextModel: { ...t.nextModel!, enabled: true, winterLowFactor: 1.5, winterPeakFactor: 0.7 } }],
      ];
      lines.push(`--- tariff comparison, ${latest.label ?? latest.year}`);
      for (const [name, tariffs] of variants) {
        const base = { consumption: sampleConsumption(s.consumptionAnnualKWh), ev: s.ev, pvPerKWp: pvEntry ? load(pvEntry.file) : samplePvPerKWp(s.pvAnnualYield), spot, tariffs, pv: s.pv, battery: s.battery, investment: s.investment };
        for (const sc of techScenarios(base)) {
          const cf = sc.r.cashflows;
          lines.push(`${name} | ${sc.label} | y1 ${Math.round(cf[1].savings)} y2 ${Math.round(cf[2].savings)} y3 ${Math.round(cf[3].savings)} | NPV ${Math.round(sc.r.npv)} | payback ${sc.r.simplePaybackYears?.toFixed(1) ?? '-'}`);
        }
        const diy = batterySizeScenarios({ ...base, investment: { ...s.investment, batteryCostPerKWh: 1600 } }, [10, 15, 20, 30]);
        lines.push(`${name} | DIY 1600 kr/kWh with solar: ` + diy.map((r) => `${r.capacityKWh} kWh NPV ${Math.round(r.withSolar.r.npv)}`).join(', ') + ' | alone: ' + diy.map((r) => `${r.capacityKWh} kWh NPV ${Math.round(r.batteryOnly.r.npv)}`).join(', '));
      }
    }
    console.log(lines.join('\n'));
  }, 120_000);
});
