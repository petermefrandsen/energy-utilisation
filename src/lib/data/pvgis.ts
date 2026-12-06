// Runs both in the browser and in the Node build script.
import { toYearHours } from './energidataservice.ts';

export interface PvgisQuery {
  lat: number;
  lon: number;
  /** Panel tilt from horizontal, degrees */
  angle: number;
  /** Azimuth: 0 = south, -90 = east, 90 = west */
  aspect: number;
  year: number;
  /** System losses, % */
  loss?: number;
}

/**
 * Hourly PV output per kWp (kWh) from the EU JRC PVGIS API.
 * Note: PVGIS does not allow browser (CORS) requests, so this runs in the build script.
 */
export async function fetchPvgisYear(q: PvgisQuery, fetchFn: typeof fetch = fetch): Promise<number[]> {
  const params = new URLSearchParams({
    lat: String(q.lat),
    lon: String(q.lon),
    peakpower: '1',
    pvcalculation: '1',
    loss: String(q.loss ?? 14),
    angle: String(q.angle),
    aspect: String(q.aspect),
    startyear: String(q.year),
    endyear: String(q.year),
    outputformat: 'json',
  });
  const res = await fetchFn(`https://re.jrc.ec.europa.eu/api/v5_3/seriescalc?${params}`);
  if (!res.ok) throw new Error(`PVGIS: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  const json = (await res.json()) as { outputs: { hourly: { time: string; P: number }[] } };
  const points = json.outputs.hourly.map((r) => {
    // time like "20230101:0010" (UTC)
    const t = r.time;
    const utcMs = Date.UTC(+t.slice(0, 4), +t.slice(4, 6) - 1, +t.slice(6, 8), +t.slice(9, 11), +t.slice(11, 13));
    return { utcMs, value: r.P / 1000 };
  });
  return toYearHours(points, q.year);
}
