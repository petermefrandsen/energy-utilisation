import { HOURS_PER_YEAR, type HourlySeries } from './types';

export interface ParsedCsv {
  headers: string[];
  rows: string[][];
  delimiter: string;
}

export function parseCsv(text: string): ParsedCsv {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { headers: [], rows: [], delimiter: ',' };
  const first = lines[0];
  const counts: [string, number][] = [';', '\t', ','].map((d) => [d, first.split(d).length - 1]);
  counts.sort((a, b) => b[1] - a[1]);
  const delimiter = counts[0][1] > 0 ? counts[0][0] : ',';
  const split = (l: string) => l.split(delimiter).map((c) => c.trim().replace(/^"(.*)"$/, '$1'));
  const firstCells = split(first);
  const hasHeader = firstCells.some((c) => c !== '' && parseNumber(c, delimiter) === null);
  const headers = hasHeader ? firstCells : firstCells.map((_, i) => `Column ${i + 1}`);
  const rows = (hasHeader ? lines.slice(1) : lines).map(split);
  return { headers, rows, delimiter };
}

/** Parse "1.234,5" / "1234.5" / "0,123". Returns null for non-numbers (e.g. dates). */
export function parseNumber(raw: string, delimiter = ','): number | null {
  let s = raw.trim();
  if (s === '' || /\d[-/.]\d+[-/.]\d/.test(s) || /\d:\d/.test(s) || /[a-df-z]/i.test(s)) return null;
  if (delimiter === ';' || /^-?\d{1,3}(\.\d{3})*,\d+$/.test(s) || /^-?\d+,\d+$/.test(s)) {
    s = s.replace(/\./g, '').replace(',', '.');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const VALUE_HINTS = /(mængde|maengde|volume|quantity|kwh|value|værdi|vaerdi|consumption|forbrug|production|produktion|price|pris|spot)/i;

/** Pick the most likely value column: a header hint first, otherwise the last mostly-numeric column. */
export function guessValueColumn(csv: ParsedCsv): number {
  const numericShare = csv.headers.map((_, c) => {
    const sample = csv.rows.slice(0, 200);
    const ok = sample.filter((r) => r[c] !== undefined && parseNumber(r[c], csv.delimiter) !== null).length;
    return sample.length ? ok / sample.length : 0;
  });
  const hinted = csv.headers.findIndex((h, c) => VALUE_HINTS.test(h) && numericShare[c] > 0.8);
  if (hinted >= 0) return hinted;
  for (let c = csv.headers.length - 1; c >= 0; c--) if (numericShare[c] > 0.8) return c;
  return -1;
}

export interface SeriesImport {
  series: HourlySeries;
  warnings: string[];
}

export type Aggregation = 'sum' | 'mean';

/**
 * Turn a column into an 8760-hour series by row order. Handles 15-minute data (aggregates
 * 4 rows per hour), leap years (drops the surplus) and short files (repeats to fill the year).
 */
const DAYS_BEFORE_MONTH = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];

/** Parse "01-06-2021 00:00:00", "01.06.2021 00:00", "2021-06-01 00:00", "2021-06-01T00:00:00(Z)" as wall-clock time (ms, UTC-based). */
export function parseDateTime(raw: string): number | null {
  const s = raw.trim();
  let m = /^(\d{1,2})[-./](\d{1,2})[-./](\d{4})(?:[ T](\d{1,2}):(\d{2}))?/.exec(s);
  if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 0), +(m[5] ?? 0));
  m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(s);
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0));
  return null;
}

/** First column where most rows parse as a date/time, or -1. */
export function guessDateColumn(csv: ParsedCsv): number {
  const sample = csv.rows.slice(0, 50);
  for (let c = 0; c < csv.headers.length; c++) {
    const ok = sample.filter((r) => r[c] !== undefined && parseDateTime(r[c]) !== null).length;
    if (sample.length && ok / sample.length > 0.9) return c;
  }
  return -1;
}

/** Hour of the 365-day year for a wall-clock timestamp; null for 29 February. */
function hourOfYear(ms: number): number | null {
  const d = new Date(ms);
  const month = d.getUTCMonth();
  const day = d.getUTCDate();
  if (month === 1 && day === 29) return null;
  return (DAYS_BEFORE_MONTH[month] + day - 1) * 24 + d.getUTCHours();
}

const fmtDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Timestamped import: uses the latest 12 months in the file and places each value on its calendar
 * hour, so multi-year exports (e.g. Eloverblik) line up with the app's January–December year.
 */
function toHourlyByDate(csv: ParsedCsv, dateCol: number, column: number, aggregation: Aggregation): SeriesImport | null {
  const pts: { t: number; v: number }[] = [];
  for (const r of csv.rows) {
    const t = r[dateCol] !== undefined ? parseDateTime(r[dateCol]) : null;
    const v = r[column] !== undefined ? parseNumber(r[column], csv.delimiter) : null;
    if (t !== null && v !== null) pts.push({ t, v });
  }
  if (pts.length < 24) return null;
  let last = -Infinity;
  for (const p of pts) if (p.t > last) last = p.t;
  const end = Math.floor(last / 3600_000) * 3600_000 + 3600_000;
  const start = end - HOURS_PER_YEAR * 3600_000;
  const sums = new Float64Array(HOURS_PER_YEAR);
  const counts = new Uint16Array(HOURS_PER_YEAR);
  let first = Infinity;
  for (const p of pts) {
    if (p.t < start || p.t >= end) continue;
    const h = hourOfYear(p.t);
    if (h === null) continue;
    sums[h] += p.v;
    counts[h]++;
    if (p.t < first) first = p.t;
  }
  const isSubHourly = pts.length > 1 && Math.abs(pts[1].t - pts[0].t) < 3600_000;
  const series = new Float64Array(HOURS_PER_YEAR);
  let filled = 0;
  let prev = 0;
  for (let h = 0; h < HOURS_PER_YEAR; h++) {
    if (counts[h] > 0) {
      prev = aggregation === 'sum' ? sums[h] : sums[h] / counts[h];
      filled++;
    }
    series[h] = prev;
  }
  const warnings = [`Using the latest 12 months: ${fmtDate(first)} to ${fmtDate(end - 1)}, placed on calendar hours.`];
  if (isSubHourly) warnings.push('Sub-hourly data aggregated to hourly values.');
  if (filled < HOURS_PER_YEAR * 0.95) warnings.push(`Only ${filled} of ${HOURS_PER_YEAR} hours have data; gaps are filled with the previous hour.`);
  return { series, warnings };
}

export function toHourlySeries(csv: ParsedCsv, column: number, aggregation: Aggregation): SeriesImport {
  const dateCol = guessDateColumn(csv);
  if (dateCol >= 0 && dateCol !== column) {
    const byDate = toHourlyByDate(csv, dateCol, column, aggregation);
    if (byDate) return byDate;
  }
  const warnings: string[] = [];
  const values: number[] = [];
  let skipped = 0;
  for (const r of csv.rows) {
    const n = r[column] !== undefined ? parseNumber(r[column], csv.delimiter) : null;
    if (n === null) skipped++;
    else values.push(n);
  }
  if (skipped > 0) warnings.push(`${skipped} rows without a number were skipped.`);
  if (values.length === 0) return { series: new Float64Array(HOURS_PER_YEAR), warnings: [...warnings, 'No numeric values found.'] };

  let hourly = values;
  if (values.length >= HOURS_PER_YEAR * 4 - 100) {
    hourly = [];
    for (let i = 0; i + 3 < values.length; i += 4) {
      const chunk = values.slice(i, i + 4);
      const s = chunk.reduce((a, b) => a + b, 0);
      hourly.push(aggregation === 'sum' ? s : s / 4);
    }
    warnings.push('Detected 15-minute data; aggregated to hourly values.');
  }

  const series = new Float64Array(HOURS_PER_YEAR);
  if (hourly.length > HOURS_PER_YEAR) {
    warnings.push(`File has ${hourly.length} hours; using the first ${HOURS_PER_YEAR}.`);
  } else if (hourly.length < HOURS_PER_YEAR) {
    warnings.push(`File has only ${hourly.length} hours; the data is repeated to fill a full year.`);
  }
  for (let i = 0; i < HOURS_PER_YEAR; i++) series[i] = hourly[i % hourly.length];
  return { series, warnings };
}

export function seriesToCsv(name: string, series: HourlySeries): string {
  const lines = [`hour;${name}`];
  for (let i = 0; i < series.length; i++) lines.push(`${i};${series[i].toFixed(4).replace('.', ',')}`);
  return lines.join('\n');
}

export interface EvSplit {
  house: HourlySeries;
  ev: HourlySeries;
  evKWh: number;
}

/**
 * Separate likely car charging from measured consumption: hours above `thresholdKWh` are treated as
 * the typical house load for that hour of day (median of the other hours) plus car charging on top.
 */
export function splitEvCharging(series: HourlySeries, thresholdKWh = 2.5): EvSplit {
  const n = series.length;
  const byHour: number[][] = Array.from({ length: 24 }, () => []);
  for (let i = 0; i < n; i++) if (series[i] <= thresholdKWh) byHour[i % 24].push(series[i]);
  const typical = byHour.map((v) => {
    if (!v.length) return 0;
    const s = [...v].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  });
  const house = new Float64Array(n);
  const ev = new Float64Array(n);
  let evKWh = 0;
  for (let i = 0; i < n; i++) {
    if (series[i] > thresholdKWh) {
      house[i] = Math.min(series[i], typical[i % 24]);
      ev[i] = series[i] - house[i];
      evKWh += ev[i];
    } else {
      house[i] = series[i];
    }
  }
  return { house, ev, evKWh };
}
