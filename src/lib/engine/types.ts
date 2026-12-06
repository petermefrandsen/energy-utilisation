/** One value per hour of a (non-leap) year: 8760 entries, starting 1 Jan 00:00 local time. */
export type HourlySeries = Float64Array;

export const HOURS_PER_YEAR = 8760;

export interface TariffPeriod {
  /** DKK/kWh excl. VAT */
  low: number;
  high: number;
  peak: number;
}

export interface GridTariffs {
  /** Grid company time-of-use tariff, winter = Oct–Mar */
  winter: TariffPeriod;
  /** summer = Apr–Sep */
  summer: TariffPeriod;
  /** Energinet transmission + system tariff, DKK/kWh excl. VAT */
  energinet: number;
  /** Electricity supplier markup on spot, DKK/kWh excl. VAT */
  supplierMarkup: number;
  /** Elafgift in the first years, DKK/kWh excl. VAT */
  electricityTaxNow: number;
  /** Number of years electricityTaxNow applies (e.g. 2 for the 2026–2027 reduction) */
  electricityTaxNowYears: number;
  /** Elafgift afterwards, DKK/kWh excl. VAT */
  electricityTaxLater: number;
  /** VAT rate, e.g. 0.25 */
  vat: number;
  /** Fee deducted from spot price when selling surplus, DKK/kWh */
  exportFee: number;
  /** Feed-in tariff paid to the grid company for exported energy, DKK/kWh */
  exportGridTariff: number;
}

export interface PvConfig {
  enabled: boolean;
  /** Installed DC capacity, kWp */
  kWp: number;
  /** Yearly degradation, e.g. 0.005 */
  degradation: number;
}

export interface BatteryConfig {
  enabled: boolean;
  /** Usable capacity, kWh */
  capacityKWh: number;
  /** Max charge/discharge power, kW */
  powerKW: number;
  /** Round-trip efficiency, e.g. 0.9 */
  roundTripEfficiency: number;
  /** Also charge from grid in cheap hours to discharge in expensive hours */
  gridArbitrage: boolean;
}

export interface Investment {
  pvCostPerKWp: number;
  batteryCostPerKWh: number;
  fixedInstallCost: number;
  /** Yearly operations & maintenance, DKK */
  yearlyOandM: number;
  /** Replacement cost of inverter, DKK, paid in inverterReplacementYear (0 = none) */
  inverterReplacementCost: number;
  inverterReplacementYear: number;
  lifetimeYears: number;
  /** Nominal discount rate, e.g. 0.05 */
  discountRate: number;
  /** Yearly electricity price escalation, e.g. 0.02 */
  priceEscalation: number;
}

export interface Inputs {
  consumption: HourlySeries; // kWh per hour
  pvPerKWp: HourlySeries; // kWh per kWp per hour
  spot: HourlySeries; // DKK/kWh excl. VAT
  tariffs: GridTariffs;
  pv: PvConfig;
  battery: BatteryConfig;
  investment: Investment;
}

export interface HourlyFlows {
  gridImport: HourlySeries;
  gridExport: HourlySeries;
  pvProduction: HourlySeries;
  selfConsumed: HourlySeries;
  batteryCharge: HourlySeries;
  batteryDischarge: HourlySeries;
  soc: HourlySeries;
}

export interface YearEnergySummary {
  consumption: number;
  pvProduction: number;
  selfConsumed: number;
  gridImport: number;
  gridExport: number;
  batteryThroughput: number;
  /** PV energy dropped because export prices were negative */
  curtailed: number;
}

export interface MonthlyRow {
  month: number;
  consumption: number;
  pvProduction: number;
  gridImport: number;
  gridExport: number;
  baselineCost: number;
  scenarioCost: number;
}

export interface CashflowRow {
  year: number;
  savings: number;
  costs: number;
  net: number;
  cumulative: number;
  discountedCumulative: number;
}

export interface Result {
  energy: YearEnergySummary;
  selfConsumptionRatio: number;
  selfSufficiencyRatio: number;
  baselineYearCost: number;
  scenarioYearCost: number;
  yearOneSavings: number;
  capex: number;
  npv: number;
  irr: number | null;
  simplePaybackYears: number | null;
  discountedPaybackYears: number | null;
  monthly: MonthlyRow[];
  cashflows: CashflowRow[];
  flows: HourlyFlows;
}
