/**
 * Downloads real sample data into public/data at build time (run in GitHub Actions):
 * - DK1 and DK2 hourly spot prices for the last full calendar year (Energi Data Service)
 * - PVGIS hourly PV yield per kWp for Odder (DK1) for a grid of tilts and orientations
 *
 * Failures are non-fatal: the app falls back to synthetic sample data for anything missing.
 * Usage: node scripts/fetch-data.ts
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { fetchSpotYear, type PriceArea } from '../src/lib/data/energidataservice.ts';
import { fetchPvgisYear } from '../src/lib/data/pvgis.ts';

const OUT = new URL('../public/data/', import.meta.url);
const SITE = { name: 'Odder', lat: 55.973, lon: 10.153 };
const PVGIS_YEAR = 2023; // latest year in PVGIS-SARAH3
// Includes the house's own roof: 12° tilt facing 256° compass = 76° in PVGIS (0 = south, 90 = west)
const ANGLES = [12, 15, 30, 45];
const ASPECTS = [-90, -45, 0, 45, 76, 90];

/** Retry with backoff: Energi Data Service and PVGIS both rate-limit (HTTP 429). */
async function retry<T>(fn: () => Promise<T>, attempts = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= attempts) throw e;
      await new Promise((r) => setTimeout(r, 2000 * 2 ** i));
    }
  }
}

const round = (v: number[], d: number) => v.map((x) => Math.round(x * 10 ** d) / 10 ** d);

interface Manifest {
  generated: string;
  spot: { area: PriceArea; year: number; file: string; mean: number }[];
  pv: { site: string; lat: number; lon: number; year: number; angle: number; aspect: number; file: string; annual: number }[];
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const manifest: Manifest = { generated: new Date().toISOString(), spot: [], pv: [] };
  const lastYear = new Date().getUTCFullYear() - 1;
  // DK1: last four full years (incl. the 2022 price crisis) for sensitivity; DK2: last year only
  const jobs: [PriceArea, number][] = [
    ...[3, 2, 1, 0].map((k): [PriceArea, number] => ['DK1', lastYear - k]),
    ['DK2', lastYear],
  ];

  for (const [area, spotYear] of jobs) {
    try {
      const values = round(await retry(() => fetchSpotYear(area, spotYear)), 4);
      const file = `spot-${area}-${spotYear}.json`;
      await writeFile(new URL(file, OUT), JSON.stringify(values));
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      manifest.spot.push({ area, year: spotYear, file, mean });
      console.log(`spot ${area} ${spotYear}: mean ${mean.toFixed(3)} DKK/kWh`);
    } catch (e) {
      console.warn(`spot ${area} ${spotYear} failed: ${(e as Error).message}`);
    }
    await new Promise((r) => setTimeout(r, 5000));
  }

  for (const angle of ANGLES) {
    for (const aspect of ASPECTS) {
      try {
        const values = round(await retry(() => fetchPvgisYear({ lat: SITE.lat, lon: SITE.lon, angle, aspect, year: PVGIS_YEAR })), 4);
        const file = `pv-${SITE.name.toLowerCase()}-${angle}-${aspect}.json`;
        await writeFile(new URL(file, OUT), JSON.stringify(values));
        const annual = values.reduce((a, b) => a + b, 0);
        manifest.pv.push({ site: SITE.name, lat: SITE.lat, lon: SITE.lon, year: PVGIS_YEAR, angle, aspect, file, annual });
        console.log(`pv ${angle}° / ${aspect}°: ${annual.toFixed(0)} kWh/kWp`);
      } catch (e) {
        console.warn(`pv ${angle}/${aspect} failed: ${(e as Error).message}`);
      }
      await new Promise((r) => setTimeout(r, 300));
    }
  }

  await writeFile(new URL('index.json', OUT), JSON.stringify(manifest, null, 2));
}

main();
