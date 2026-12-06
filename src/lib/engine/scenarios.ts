import { analyse } from './finance';
import type { GridTariffs, Inputs, Result } from './types';

export interface Scenario {
  label: string;
  description: string;
  r: Result;
}

const withTariffs = (inputs: Inputs, patch: Partial<GridTariffs>): Inputs => ({ ...inputs, tariffs: { ...inputs.tariffs, ...patch } });

/** Same sizes and prices, different technology mixes and battery strategies. */
export function techScenarios(inputs: Inputs): Scenario[] {
  const v = (label: string, description: string, pv: boolean, bat: boolean, arbitrage: boolean, gridExport: boolean): Scenario => ({
    label,
    description,
    r: analyse({ ...inputs, pv: { ...inputs.pv, enabled: pv }, battery: { ...inputs.battery, enabled: bat, gridArbitrage: arbitrage, gridExport } }),
  });
  const b = inputs.battery;
  return [
    v('Solar only', 'Solar panels, no battery', true, false, false, false),
    v('Battery only', 'No solar; charges in cheap hours, covers the house in expensive hours', false, true, true, false),
    v('Battery trading', 'No solar; also sells to the grid at the day\'s price peaks', false, true, true, true),
    v('Solar + battery', 'Both, battery strategy as set under Technology', true, true, b.gridArbitrage, !!b.gridExport),
    v('Solar + battery trading', 'Both; battery also charges cheap and sells at price peaks', true, true, true, true),
  ];
}

/** Same technology, different rules for selling surplus power and electricity tax. */
export function policyScenarios(inputs: Inputs): Scenario[] {
  const t = inputs.tariffs;
  const fmt = (v: number) => `${(v * 100).toFixed(0)} øre`;
  return [
    { label: 'Your settings', description: 'As entered under tariffs and taxes', r: analyse(inputs) },
    {
      label: 'Spot price minus fees',
      description: `Typical 2026 production agreement: spot − ${fmt(t.exportFee)} supplier fee − ~1 øre Energinet feed-in`,
      r: analyse(withTariffs(inputs, { exportMode: 'spot', exportExtraTariff: 0 })),
    },
    {
      label: 'Fixed export price',
      description: `Fixed ${fmt(t.exportFixedPrice)}/kWh regardless of the hour`,
      r: analyse(withTariffs(inputs, { exportMode: 'fixed', exportExtraTariff: 0 })),
    },
    {
      label: 'New producer tariff',
      description: 'A grid tariff on feed-in has been discussed; modelled as an extra 20 øre/kWh deducted',
      r: analyse(withTariffs(inputs, { exportMode: 'spot', exportExtraTariff: 0.2 })),
    },
    {
      label: 'No payment for export',
      description: 'Worst case, e.g. zero-export inverter or no production agreement',
      r: analyse(withTariffs(inputs, { exportMode: 'fixed', exportFixedPrice: 0, exportGridTariff: 0, exportExtraTariff: 0, exportYearlyFees: 0 })),
    },
    {
      label: 'Elafgift stays low',
      description: 'The 2026–2027 reduction to 0.8 øre is made permanent',
      r: analyse(withTariffs(inputs, { electricityTaxLater: t.electricityTaxNow })),
    },
  ];
}
