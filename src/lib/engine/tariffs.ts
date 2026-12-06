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
  return (spot - t.exportFee - t.exportGridTariff) * esc;
}

/**
 * Indicative 2026 defaults, excl. VAT (DKK/kWh). Grid tariffs resemble a typical
 * Zealand/Copenhagen grid company; edit to match your own grid company.
 * Elafgift is reduced to the EU minimum (0.8 øre) in 2026–2027, then assumed back at the 2025 level.
 */
export const DEFAULT_TARIFFS: GridTariffs = {
  winter: { low: 0.14, high: 0.41, peak: 1.23 },
  summer: { low: 0.14, high: 0.21, peak: 0.54 },
  energinet: 0.15,
  supplierMarkup: 0.05,
  electricityTaxNow: 0.008,
  electricityTaxNowYears: 2,
  electricityTaxLater: 0.727,
  vat: 0.25,
  exportFee: 0.03,
  exportGridTariff: 0.01,
};
