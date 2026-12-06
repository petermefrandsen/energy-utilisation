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
  /** How exported energy is paid: spot price minus fees, or a fixed price */
  exportMode: 'spot' | 'fixed';
  /** Fixed export price, DKK/kWh (exportMode = 'fixed') */
  exportFixedPrice: number;
  /** Supplier fee deducted from spot price when selling surplus, DKK/kWh */
  exportFee: number;
  /** Feed-in tariffs for exported energy (Energinet indfødning + balance, grid company), DKK/kWh */
  exportGridTariff: number;
  /** Extra producer tariff scenario (discussed, not adopted), DKK/kWh */
  exportExtraTariff: number;
  /** Yearly fixed fees for being a producer (grid company + supplier subscription), DKK */
  exportYearlyFees: number;
  /** Max power through the grid connection (main fuse), kW. Applies to import and export. */
  gridConnectionKW: number;
  /**
   * Next grid tariff model (Tarifmodel 3.5, planned from 1 Jan 2028): winter night tariff up,
   * winter peak down. Prices not published yet, so modelled as factors on the winter tariffs.
   */
  nextModel?: TariffModelChange;
}

export interface TariffModelChange {
  enabled: boolean;
  /** First year (1-based project year; year 1 = 2027) the new model applies */
  fromYear: number;
  /** Factor on the winter low (00–06) tariff, e.g. 1.25 */
  winterLowFactor: number;
  /** Factor on the winter peak (17–21) tariff, e.g. 0.85 */
  winterPeakFactor: number;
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
  /** Let the battery also cover car charging. Off: it only covers the house's own (inflexible) load. */
  coverCars?: boolean;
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
  /** Battery life in years; it is replaced at this age if the project runs longer (0 = never) */
  batteryLifetimeYears?: number;
  /** Replacement price as a share of today's battery price (prices are expected to fall), e.g. 0.6 */
  batteryReplacementShare?: number;
  /** Nominal discount rate, e.g. 0.05 */
  discountRate: number;
  /** Yearly electricity price escalation, e.g. 0.02 */
  priceEscalation: number;
}

export interface CarConfig {
  name: string;
  /** Driving per year, km */
  annualKm: number;
}

export interface EvConfig {
  enabled: boolean;
  /** Total driving per year, km. Ignored when `cars` is set (the cars' km are added up). */
  annualKm: number;
  /** Cars sharing the charger; energy is split by km */
  cars?: CarConfig[];
  kWhPer100Km: number;
  /** Charger power, kW */
  chargerKW: number;
  /** Hour the car is plugged in (0–23) */
  arriveHour: number;
  /** Hour the car must be charged by (0–23) */
  departHour: number;
  /** Charge in the cheapest hours of the plug-in window instead of immediately */
  smartCharging: boolean;
  /** Prefer hours with solar surplus (valued at the export price) when smart charging */
  solarAware: boolean;
  /** Car is at home and plugged in all day on Saturdays and Sundays */
  homeWeekends?: boolean;
  /** Share of grid energy that ends up in the car battery, e.g. 0.9 */
  chargingEfficiency: number;
  /** Cars use more energy per km in cold months (kWhPer100Km is then the yearly average) */
  seasonal?: boolean;
}

export interface Inputs {
  /** House consumption incl. extra loads, excl. EV, kWh per hour */
  consumption: HourlySeries;
  /** Electric car(s); charging is scheduled per scenario (with/without solar) */
  ev?: EvConfig;
  /** Set internally: load used for the no-investment baseline when it differs from `consumption` */
  baselineConsumption?: HourlySeries;
  /** Set internally: the house's own load without car charging */
  houseConsumption?: HourlySeries;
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
  /** PV energy dropped because export prices were negative or the grid connection was full */
  curtailed: number;
  /** Hours where import would exceed the grid connection limit */
  hoursAtGridLimit: number;
  /** Peak hourly grid import, kW */
  peakImportKW: number;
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

export interface EvSummary {
  /** kWh drawn for charging per year (incl. charging losses) */
  annualKWh: number;
  unmetKWh: number;
  limitedHours: number;
  /** kWh of charging covered directly by solar surplus (scenario) */
  fromSolarKWh: number;
  /** kWh of charging covered by the home battery (share of battery discharge in hours the cars charge) */
  fromBatteryKWh: number;
}

export interface Result {
  ev: EvSummary | null;
  /** Hourly loads in the scenario: house (incl. extra loads) and car charging */
  loads: { house: HourlySeries; ev: HourlySeries };
  importPrices: HourlySeries;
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
