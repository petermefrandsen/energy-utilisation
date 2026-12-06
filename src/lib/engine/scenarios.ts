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
  const v = (label: string, description: string, pv: boolean, bat: boolean, arbitrage: boolean): Scenario => ({
    label,
    description,
    r: analyse({ ...inputs, pv: { ...inputs.pv, enabled: pv }, battery: { ...inputs.battery, enabled: bat, gridArbitrage: arbitrage } }),
  });
  return [
    v('Solar only', 'Solar panels, no battery', true, false, false),
    // Without solar a battery can only save money by charging in cheap hours for the house's expensive hours
    v('Battery only', 'No solar; charges in cheap hours, covers the house in expensive hours', false, true, true),
    v('Solar + battery', 'Both; battery stores solar surplus for the house', true, true, inputs.battery.gridArbitrage),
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
      description: `Typical production agreement: spot − ${fmt(t.exportFee)} supplier fee − ~1 øre Energinet feed-in`,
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
    {
      label: 'Tarifmodel 3.0 continues',
      description: "Today's time-of-use model is kept after 2027 (no cheaper winter peak, no dearer winter night)",
      r: analyse(withTariffs(inputs, { nextModel: t.nextModel ? { ...t.nextModel, enabled: false } : undefined })),
    },
    {
      label: 'Stronger winter peak cut',
      description: 'Tarifmodel 3.5 with a bigger shift: winter night ×1.5, winter peak ×0.7 from 2028',
      r: analyse(withTariffs(inputs, { nextModel: { enabled: true, fromYear: t.nextModel?.fromYear ?? 2, winterLowFactor: 1.5, winterPeakFactor: 0.7 } })),
    },
  ];
}

export interface SizeRow {
  capacityKWh: number;
  batteryOnly: Scenario;
  withSolar: Scenario;
}

/** Battery sizes with and without solar; price per kWh and power as set (power at least capacity / 3). */
export function batterySizeScenarios(inputs: Inputs, sizes = [5, 10, 15, 20, 30]): SizeRow[] {
  return sizes.map((capacityKWh) => {
    const battery = { ...inputs.battery, enabled: true, capacityKWh, powerKW: Math.max(inputs.battery.powerKW, capacityKWh / 3) };
    return {
      capacityKWh,
      batteryOnly: { label: `${capacityKWh} kWh`, description: 'Battery only', r: analyse({ ...inputs, pv: { ...inputs.pv, enabled: false }, battery: { ...battery, gridArbitrage: true } }) },
      withSolar: { label: `${capacityKWh} kWh`, description: 'With solar', r: analyse({ ...inputs, pv: { ...inputs.pv, enabled: true }, battery }) },
    };
  });
}
