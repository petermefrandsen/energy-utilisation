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

const VALUE_HINTS = /(mængde|maengde|quantity|kwh|value|værdi|vaerdi|consumption|forbrug|production|produktion|price|pris|spot)/i;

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
export function toHourlySeries(csv: ParsedCsv, column: number, aggregation: Aggregation): SeriesImport {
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
