import { describe, expect, it } from 'vitest';
import { fetchSpotYear, toYearHours } from './energidataservice';
import { fetchPvgisYear } from './pvgis';

const jsonResponse = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

describe('toYearHours', () => {
  it('maps UTC to CET hours, averages and fills gaps', () => {
    const y = 2025;
    const t0 = Date.UTC(2024, 11, 31, 23); // 00:00 CET 1 Jan
    const v = toYearHours(
      [
        { utcMs: t0, value: 1 },
        { utcMs: t0 + 15 * 60_000, value: 3 },
        { utcMs: t0 + 2 * 3600_000, value: 5 },
      ],
      y,
    );
    expect(v.length).toBe(8760);
    expect(v[0]).toBe(2);
    expect(v[1]).toBe(2); // gap filled
    expect(v[2]).toBe(5);
  });

  it('drops 29 February in leap years', () => {
    const feb29 = Date.UTC(2024, 1, 29, 10);
    const mar1 = Date.UTC(2024, 2, 1, 10);
    const v = toYearHours([{ utcMs: feb29, value: 9 }, { utcMs: mar1, value: 7 }], 2024);
    expect(v[59 * 24 + 11]).toBe(7);
  });
});

describe('fetchSpotYear', () => {
  it('uses Elspotprices before Oct 2025 and DayAheadPrices after, converting DKK/MWh', async () => {
    const urls: string[] = [];
    const fake = (async (url: string) => {
      urls.push(url);
      const recs: Record<string, unknown>[] = [];
      if (url.includes('/Elspotprices')) {
        for (let h = 0; h < 8000; h++) recs.push({ PriceArea: 'DK1', HourUTC: new Date(Date.UTC(2024, 11, 31, 23) + h * 3600_000).toISOString().slice(0, 19), SpotPriceDKK: 500 });
      } else {
        recs.push({ PriceArea: 'DK1', TimeUTC: '2025-12-31T22:00:00', DayAheadPriceDKK: 1000 });
      }
      return jsonResponse({ records: recs });
    }) as unknown as typeof fetch;
    const v = await fetchSpotYear('DK1', 2025, fake);
    expect(urls.length).toBe(2);
    expect(v[0]).toBeCloseTo(0.5);
    expect(v[8759]).toBeCloseTo(1);
  });
});

describe('fetchPvgisYear', () => {
  it('parses PVGIS hourly output to kWh per kWp', async () => {
    const fake = (async () =>
      jsonResponse({ outputs: { hourly: [{ time: '20230601:1110', P: 600 }] } })) as unknown as typeof fetch;
    const v = await fetchPvgisYear({ lat: 56, lon: 10, angle: 30, aspect: 0, year: 2023 }, fake);
    const idx = (31 + 28 + 31 + 30 + 31) * 24 + 12; // 1 Jun 11 UTC = 12 CET
    expect(v[idx]).toBeCloseTo(0.6);
  });
});
