import { hourInfo, isWinter } from './calendar';
import type { GridTariffs } from './types';

export type TariffBand = 'low' | 'high' | 'peak';

/** Danish time-of-use bands used by most grid companies (Radius, Cerius, N1, …). */
export function tariffBand(hourOfDay: number): TariffBand {
  if (hourOfDay < 6) return 'low';
  if (hourOfDay >= 17 && hourOfDay < 21) return 'peak';
  return 'high';
}

export function gridTariffAt(t: GridTariffs, hourIndex: number): number {
  const info = hourInfo(hourIndex);
  const season = isWinter(info.month) ? t.winter : t.summer;
  return season[tariffBand(info.hourOfDay)];
}

export function electricityTaxForYear(t: GridTariffs, year: number): number {
  return year <= t.electricityTaxNowYears ? t.electricityTaxNow : t.electricityTaxLater;
}

/** Price paid per imported kWh, incl. VAT, DKK. `year` is 1-based. */
export function importPrice(t: GridTariffs, spot: number, hourIndex: number, year: number, escalation: number): number {
  const esc = Math.pow(1 + escalation, year - 1);
  const ex = (spot + t.supplierMarkup + gridTariffAt(t, hourIndex) + t.energinet) * esc + electricityTaxForYear(t, year);
  return ex * (1 + t.vat);
}

/** Value received per exported kWh, DKK (private persons: no VAT). */
export function exportPrice(t: GridTariffs, spot: number, year: number, escalation: number): number {
  const esc = Math.pow(1 + escalation, year - 1);
  const gross = t.exportMode === 'fixed' ? t.exportFixedPrice : spot - t.exportFee;
  return (gross - t.exportGridTariff - t.exportExtraTariff) * esc;
}

/**
 * 2026 defaults for DK1 / Dinel (grid area 233), excl. VAT (DKK/kWh). Edit to match your own grid company.
 * - Dinel C-customer tariffs 2026 (incl. VAT: low 7.69, high 23.08/11.54, peak 69.24/30.00 øre) divided by 1.25.
 * - Energinet 2026: systemtarif 7.2 øre + nettarif 4.3 øre.
 * - Supplier: OK El Højt Forbrug, spot + 0 øre up to 15,000 kWh/yr.
 * - Elafgift is reduced to the EU minimum (0.8 øre) in 2026–2027 and assumed back at the 2025 level (72.7 øre) from 2028.
 * - Export: spot minus supplier fee, minus Energinet indfødningstarif 0.50 øre + balancetarif 0.53 øre.
 * - Grid connection: 3 × 25 A ≈ 17.3 kW.
 */
export const DEFAULT_TARIFFS: GridTariffs = {
  winter: { low: 0.0615, high: 0.1846, peak: 0.5539 },
  summer: { low: 0.0615, high: 0.0923, peak: 0.24 },
  energinet: 0.115,
  supplierMarkup: 0, // OK El Højt Forbrug: 0 øre markup up to 15,000 kWh/yr (subscription is a fixed cost)
  electricityTaxNow: 0.008,
  electricityTaxNowYears: 2,
  electricityTaxLater: 0.727,
  vat: 0.25,
  exportMode: 'spot',
  exportFixedPrice: 0.5,
  exportFee: 0.03,
  exportGridTariff: 0.0103,
  exportExtraTariff: 0,
  exportYearlyFees: 161,
  gridConnectionKW: 17.3,
};
