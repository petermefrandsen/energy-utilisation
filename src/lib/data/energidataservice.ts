// Self-contained (no imports) so it can run both in the browser and in the Node build script.

export type PriceArea = 'DK1' | 'DK2';

const API = 'https://api.energidataservice.dk/dataset';
/** Energinet switched from hourly Elspotprices to 15-minute DayAheadPrices on 1 Oct 2025. */
const DAY_AHEAD_START = '2025-10-01';

interface Rec {
  area: string;
  utc: string;
  dkkPerMWh: number | null;
}

async function fetchDataset(
  dataset: 'Elspotprices' | 'DayAheadPrices',
  areas: PriceArea[],
  start: string,
  end: string,
  fetchFn: typeof fetch,
): Promise<Rec[]> {
  const [timeCol, priceCol] = dataset === 'Elspotprices' ? ['HourUTC', 'SpotPriceDKK'] : ['TimeUTC', 'DayAheadPriceDKK'];
  const params = new URLSearchParams({
    start,
    end,
    filter: JSON.stringify({ PriceArea: areas }),
    columns: `PriceArea,${timeCol},${priceCol}`,
    sort: `${timeCol} asc`,
    limit: '0',
  });
  const res = await fetchFn(`${API}/${dataset}?${params}`);
  if (!res.ok) throw new Error(`Energi Data Service ${dataset}: HTTP ${res.status}`);
  const json = (await res.json()) as { records: Record<string, string | number | null>[] };
  return json.records.map((r) => ({ area: String(r.PriceArea ?? areas[0]), utc: String(r[timeCol]), dkkPerMWh: r[priceCol] as number | null }));
}

/**
 * Hourly spot prices (DKK/kWh excl. VAT) per area and calendar year, 8760 values each in Danish
 * winter time (CET, no DST shift) to match the app's calendar. Uses at most two requests for the
 * whole range (Energi Data Service rate-limits). 15-minute prices are averaged per hour,
 * 29 February is dropped and gaps are filled with the previous hour.
 */
export async function fetchSpotYears(
  areas: PriceArea[],
  fromYear: number,
  toYear: number,
  fetchFn: typeof fetch = fetch,
): Promise<Map<string, number[]>> {
  const start = `${fromYear}-01-01`;
  const end = `${toYear + 1}-01-01`;
  const recs: Rec[] = [];
  if (start < DAY_AHEAD_START) {
    recs.push(...(await fetchDataset('Elspotprices', areas, start, end < DAY_AHEAD_START ? end : DAY_AHEAD_START, fetchFn)));
  }
  if (end > DAY_AHEAD_START) {
    recs.push(...(await fetchDataset('DayAheadPrices', areas, start > DAY_AHEAD_START ? start : DAY_AHEAD_START, end, fetchFn)));
  }
  const out = new Map<string, number[]>();
  for (const area of areas) {
    const pts = recs
      .filter((r) => r.area === area && r.dkkPerMWh !== null)
      .map((r) => ({ utcMs: Date.parse(r.utc.endsWith('Z') ? r.utc : `${r.utc}Z`), value: (r.dkkPerMWh as number) / 1000 }));
    for (let y = fromYear; y <= toYear; y++) {
      const y0 = Date.UTC(y, 0, 1) - 3600_000;
      const y1 = Date.UTC(y + 1, 0, 1) - 3600_000;
      const inYear = pts.filter((p) => p.utcMs >= y0 && p.utcMs < y1);
      if (inYear.length > 24 * 300) out.set(`${area}-${y}`, toYearHours(inYear, y));
    }
  }
  return out;
}

/** One area and calendar year; see fetchSpotYears. */
export async function fetchSpotYear(area: PriceArea, year: number, fetchFn: typeof fetch = fetch): Promise<number[]> {
  const v = (await fetchSpotYears([area], year, year, fetchFn)).get(`${area}-${year}`);
  if (!v) throw new Error(`No ${area} prices found for ${year}`);
  return v;
}

const HOURS = 8760;

/** Average timestamped values into the 8760 CET hours of `year`. */
export function toYearHours(points: { utcMs: number; value: number }[], year: number): number[] {
  const sums = new Float64Array(HOURS);
  const counts = new Uint16Array(HOURS);
  const yearStart = Date.UTC(year, 0, 1) - 3600_000; // 00:00 CET
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  for (const p of points) {
    let h = Math.floor((p.utcMs - yearStart) / 3600_000);
    if (leap) {
      const day = Math.floor(h / 24);
      if (day === 59) continue; // 29 Feb
      if (day > 59) h -= 24;
    }
    if (h < 0 || h >= HOURS) continue;
    sums[h] += p.value;
    counts[h]++;
  }
  const out: number[] = new Array(HOURS);
  let last = 0;
  const firstIdx = counts.findIndex((c) => c > 0);
  if (firstIdx >= 0) last = sums[firstIdx] / counts[firstIdx];
  for (let h = 0; h < HOURS; h++) {
    if (counts[h] > 0) last = sums[h] / counts[h];
    out[h] = last;
  }
  return out;
}
