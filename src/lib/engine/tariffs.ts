import { hourInfo, isWinter } from './calendar';
import type { GridTariffs } from './types';

export type TariffBand = 'low' | 'high' | 'peak';

/** Danish time-of-use bands used by most grid companies (Radius, Cerius, N1, …). */
export function tariffBand(hourOfDay: number): TariffBand {
  if (hourOfDay < 6) return 'low';
  if (hourOfDay >= 17 && hourOfDay < 21) return 'peak';
  return 'high';
}

/** Grid company tariff for an hour, DKK/kWh excl. VAT. `year` is 1-based (year 1 = 2027). */
export function gridTariffAt(t: GridTariffs, hourIndex: number, year = 1): number {
  const info = hourInfo(hourIndex);
  const winter = isWinter(info.month);
  const band = tariffBand(info.hourOfDay);
  const value = (winter ? t.winter : t.summer)[band];
  const m = t.nextModel;
  if (winter && m?.enabled && year >= m.fromYear) {
    if (band === 'low') return value * m.winterLowFactor;
    if (band === 'peak') return value * m.winterPeakFactor;
  }
  return value;
}

export function electricityTaxForYear(t: GridTariffs, year: number): number {
  return year <= t.electricityTaxNowYears ? t.electricityTaxNow : t.electricityTaxLater;
}

/** Price paid per imported kWh, incl. VAT, DKK. `year` is 1-based. */
export function importPrice(t: GridTariffs, spot: number, hourIndex: number, year: number, escalation: number): number {
  const esc = Math.pow(1 + escalation, year - 1);
  const ex = (spot + t.supplierMarkup + gridTariffAt(t, hourIndex, year) + t.energinet) * esc + electricityTaxForYear(t, year);
  return ex * (1 + t.vat);
}

/** Value received per exported kWh, DKK (private persons: no VAT). */
export function exportPrice(t: GridTariffs, spot: number, year: number, escalation: number): number {
  const esc = Math.pow(1 + escalation, year - 1);
  const gross = t.exportMode === 'fixed' ? t.exportFixedPrice : spot - t.exportFee;
  return (gross - t.exportGridTariff - t.exportExtraTariff) * esc;
}

/**
 * Defaults for DK1 / Dinel (grid area 233), excl. VAT (DKK/kWh). Year 1 of the project is 2027.
 * - Dinel C-customer tariffs from 1 Jan 2027 (incl. VAT: low 8.60, high 25.79, peak 77.35 øre) divided by 1.25.
 *   Summer 2027 is not published yet: assumed to keep the 2026 summer/winter ratios (high ½, peak ≈ 0.43 of winter).
 * - Energinet 2027: systemtarif 4.9 øre + nettarif 5.6 øre = 10.5 øre (2026: 11.5).
 * - Supplier: OK El Højt Forbrug, spot + 0 øre up to 15,000 kWh/yr.
 * - Elafgift is 0.8 øre (EU minimum) in 2027 only; current law brings it back from 2028 (~72.7 øre at 2026 prices).
 * - Export: spot minus supplier fee, minus Energinet 2027 indfødningstarif 0.50 øre + balancetarif 0.42 øre.
 * - Tarifmodel 3.5 from 2028 (proposed): winter night a bit dearer, winter peak a bit cheaper. Factors are estimates.
 * - Grid connection: 3 × 25 A ≈ 17.3 kW.
 */
export const DEFAULT_TARIFFS: GridTariffs = {
  winter: { low: 0.0688, high: 0.2063, peak: 0.6188 },
  summer: { low: 0.0688, high: 0.1032, peak: 0.268 },
  energinet: 0.105,
  supplierMarkup: 0, // OK El Højt Forbrug: 0 øre markup up to 15,000 kWh/yr (subscription is a fixed cost)
  electricityTaxNow: 0.008,
  electricityTaxNowYears: 1,
  electricityTaxLater: 0.727,
  vat: 0.25,
  exportMode: 'spot',
  exportFixedPrice: 0.5,
  exportFee: 0.03,
  exportGridTariff: 0.0092,
  exportExtraTariff: 0,
  exportYearlyFees: 161,
  gridConnectionKW: 17.3,
  nextModel: { enabled: true, fromYear: 2, winterLowFactor: 1.25, winterPeakFactor: 0.85 },
};
