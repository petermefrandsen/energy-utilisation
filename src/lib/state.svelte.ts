import {
  DEFAULT_TARIFFS,
  extraLoadSeries,
  sampleConsumption,
  samplePvPerKWp,
  sampleSpot,
  scaleToTotal,
  HOURS_PER_YEAR,
  evLoadSeries,
  type BatteryConfig,
  type EvConfig,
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

export interface DataManifest {
  generated: string;
  spot: { area: 'DK1' | 'DK2'; year: number; file: string; mean: number }[];
  pv: { site: string; lat: number; lon: number; year: number; angle: number; aspect: number; file: string; annual: number }[];
}

export interface Settings {
  consumptionAnnualKWh: number;
  /** When an upload is used, rescale it to consumptionAnnualKWh */
  scaleUploadedConsumption: boolean;
  pvAnnualYield: number;
  /** Panel orientation used to pick PVGIS data */
  pvAngle: number;
  pvAspect: number;
  /** Split the array half east (-90) and half west (+90) */
  pvEastWest: boolean;
  spotMean: number;
  spotArea: 'DK1' | 'DK2';
  ev: EvConfig;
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
  pvAngle: 30,
  pvAspect: 0,
  pvEastWest: false,
  spotMean: 0.6,
  spotArea: 'DK1',
  ev: { enabled: true, annualKm: 15000, kWhPer100Km: 18, chargerKW: 11, arriveHour: 17, departHour: 7, smartCharging: true },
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
      ev: { ...fresh.ev, ...saved.ev },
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

  manifest = $state<DataManifest | null>(null);
  /** Loaded data files by name */
  files = $state<Record<string, Float64Array>>({});

  async loadManifest() {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}data/index.json`);
      if (res.ok) this.manifest = (await res.json()) as DataManifest;
    } catch {
      /* no bundled data: synthetic fallback */
    }
  }

  async ensureFile(file: string) {
    if (this.files[file]) return;
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}data/${file}`);
      if (!res.ok) return;
      const values = (await res.json()) as number[];
      this.files = { ...this.files, [file]: Float64Array.from(values) };
    } catch {
      /* ignore */
    }
  }

  /** PVGIS files needed for the chosen orientation (closest available tilt) */
  pvFilesWanted = $derived.by(() => {
    const m = this.manifest;
    if (!m || m.pv.length === 0) return [];
    const s = this.settings;
    const pick = (aspect: number) => {
      let best = m.pv[0];
      for (const e of m.pv) {
        const d = Math.abs(e.angle - s.pvAngle) + Math.abs(e.aspect - aspect);
        if (d < Math.abs(best.angle - s.pvAngle) + Math.abs(best.aspect - aspect)) best = e;
      }
      return best;
    };
    return s.pvEastWest ? [pick(-90), pick(90)] : [pick(s.pvAspect)];
  });

  spotFileWanted = $derived(this.manifest?.spot.find((e) => e.area === this.settings.spotArea) ?? null);

  /** Description of where the PV data comes from */
  pvSourceLabel = $derived.by(() => {
    if (this.uploads.pv) return this.uploads.pv.fileName;
    const w = this.pvFilesWanted;
    if (w.length && w.every((e) => this.files[e.file])) {
      const o = this.settings.pvEastWest ? 'east/west' : `${w[0].aspect}° azimuth`;
      return `PVGIS ${w[0].year}, ${w[0].site}, ${w[0].angle}° tilt, ${o}`;
    }
    return 'Synthetic profile';
  });

  spotSourceLabel = $derived.by(() => {
    if (this.uploads.spot) return this.uploads.spot.fileName;
    const w = this.spotFileWanted;
    if (w && this.files[w.file]) return `Energi Data Service, ${w.area} ${w.year}`;
    return 'Synthetic prices';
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

  baseWithExtras = $derived.by(() => {
    const total = new Float64Array(this.baseConsumption);
    for (const l of this.settings.extraLoads) {
      if (!(l.annualKWh > 0)) continue;
      const extra = extraLoadSeries(l);
      for (let i = 0; i < HOURS_PER_YEAR; i++) total[i] += extra[i];
    }
    return total;
  });

  consumption = $derived.by(() => {
    const total = new Float64Array(this.baseWithExtras);
    const ev = this.ev.series;
    for (let i = 0; i < HOURS_PER_YEAR; i++) total[i] += ev[i];
    return total;
  });

  pvPerKWp = $derived.by(() => {
    if (this.uploads.pv) return this.uploads.pv.series;
    const w = this.pvFilesWanted;
    if (w.length && w.every((e) => this.files[e.file])) {
      if (w.length === 1) return this.files[w[0].file];
      const out = new Float64Array(HOURS_PER_YEAR);
      for (const e of w) {
        const f = this.files[e.file];
        for (let i = 0; i < HOURS_PER_YEAR; i++) out[i] += f[i] / w.length;
      }
      return out;
    }
    return samplePvPerKWp(this.settings.pvAnnualYield);
  });

  spot = $derived.by(() => {
    if (this.uploads.spot) return this.uploads.spot.series;
    const w = this.spotFileWanted;
    if (w && this.files[w.file]) return this.files[w.file];
    return sampleSpot(this.settings.spotMean);
  });

  ev = $derived(evLoadSeries($state.snapshot(this.settings.ev), this.baseWithExtras, $state.snapshot(this.settings.tariffs), this.spot));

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
