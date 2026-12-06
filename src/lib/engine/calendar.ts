import { HOURS_PER_YEAR } from './types';

/** Reference non-leap year starting on a Monday would be 2029; we use 2025 (starts Wednesday) as reference. */
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const FIRST_WEEKDAY = 2; // 0 = Monday … 1 Jan 2025 is a Wednesday

export interface HourInfo {
  month: number; // 0–11
  dayOfYear: number; // 0–364
  hourOfDay: number; // 0–23
  weekday: number; // 0 = Monday … 6 = Sunday
}

const table: HourInfo[] = (() => {
  const out: HourInfo[] = [];
  let day = 0;
  for (let m = 0; m < 12; m++) {
    for (let d = 0; d < DAYS_IN_MONTH[m]; d++) {
      for (let h = 0; h < 24; h++) {
        out.push({ month: m, dayOfYear: day, hourOfDay: h, weekday: (FIRST_WEEKDAY + day) % 7 });
      }
      day++;
    }
  }
  return out;
})();

export function hourInfo(i: number): HourInfo {
  return table[i % HOURS_PER_YEAR];
}

export const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function isWinter(month: number): boolean {
  return month <= 2 || month >= 9;
}
