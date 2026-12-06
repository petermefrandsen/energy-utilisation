import {
  DEFAULT_TARIFFS,
  extraLoadSeries,
  sampleConsumption,
  samplePvPerKWp,
  sampleSpot,
  scaleToTotal,
  HOURS_PER_YEAR,
  type BatteryConfig,
  type ExtraLoad,
  type GridTariffs,
  type HourlySeries,
  type Inputs,
  type Investment,
  type PvConfig,
} from './engine';

export interface UploadedSeries {
  fileName: string;
  series: HourlySeries;
  warnings: string[];
}

export interface Settings {
  consumptionAnnualKWh: number;
  /** When an upload is used, rescale it to consumptionAnnualKWh */
  scaleUploadedConsumption: boolean;
  pvAnnualYield: number;
  spotMean: number;
  extraLoads: ExtraLoad[];
  tariffs: GridTariffs;
  pv: PvConfig;
  battery: BatteryConfig;
  investment: Investment;
}

export const DEFAULT_SETTINGS: Settings = {
  consumptionAnnualKWh: 4000,
  scaleUploadedConsumption: false,
  pvAnnualYield: 950,
  spotMean: 0.6,
  extraLoads: [],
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
};

const STORAGE_KEY = 'energy-utilisation:settings:v1';

function load(): Settings {
  const fresh = structuredClone(DEFAULT_SETTINGS);
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fresh;
    const saved = JSON.parse(raw) as Partial<Settings>;
    return {
      ...fresh,
      ...saved,
      tariffs: { ...fresh.tariffs, ...saved.tariffs, winter: { ...fresh.tariffs.winter, ...saved.tariffs?.winter }, summer: { ...fresh.tariffs.summer, ...saved.tariffs?.summer } },
      pv: { ...fresh.pv, ...saved.pv },
      battery: { ...fresh.battery, ...saved.battery },
      investment: { ...fresh.investment, ...saved.investment },
    };
  } catch {
    return fresh;
  }
}

class AppState {
  settings = $state<Settings>(load());
  uploads = $state<{ consumption: UploadedSeries | null; pv: UploadedSeries | null; spot: UploadedSeries | null }>({
    consumption: null,
    pv: null,
    spot: null,
  });

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify($state.snapshot(this.settings)));
    } catch {
      /* storage may be unavailable */
    }
  }

  reset() {
    Object.assign(this.settings, structuredClone(DEFAULT_SETTINGS));
    this.uploads = { consumption: null, pv: null, spot: null };
  }

  baseConsumption = $derived.by(() => {
    const s = this.settings;
    const up = this.uploads.consumption;
    if (!up) return sampleConsumption(s.consumptionAnnualKWh);
    return s.scaleUploadedConsumption ? scaleToTotal(up.series, s.consumptionAnnualKWh) : up.series;
  });

  consumption = $derived.by(() => {
    const total = new Float64Array(this.baseConsumption);
    for (const l of this.settings.extraLoads) {
      if (!(l.annualKWh > 0)) continue;
      const extra = extraLoadSeries(l);
      for (let i = 0; i < HOURS_PER_YEAR; i++) total[i] += extra[i];
    }
    return total;
  });

  pvPerKWp = $derived(this.uploads.pv?.series ?? samplePvPerKWp(this.settings.pvAnnualYield));
  spot = $derived(this.uploads.spot?.series ?? sampleSpot(this.settings.spotMean));

  inputs = $derived.by<Inputs>(() => ({
    consumption: this.consumption,
    pvPerKWp: this.pvPerKWp,
    spot: this.spot,
    tariffs: $state.snapshot(this.settings.tariffs),
    pv: $state.snapshot(this.settings.pv),
    battery: $state.snapshot(this.settings.battery),
    investment: $state.snapshot(this.settings.investment),
  }));
}

export const app = new AppState();
