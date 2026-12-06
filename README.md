# energy-utilisation

Business case analysis for home energy investments (solar panels, batteries, EV charging) in Denmark.
Svelte 5 + TypeScript + Vite, deployed to GitHub Pages.

**Live POC:** https://petermefrandsen.github.io/energy-utilisation/

## What it does

- Simulates every hour of a year: consumption, solar production, battery dispatch, grid import/export.
- Prices each hour with spot price, grid tariffs (time-of-use, winter/summer), Energinet tariffs, elafgift and VAT.
- Projects the result over the lifetime (panel degradation, price escalation, O&M, inverter replacement) and
  reports NPV, IRR, simple and discounted payback, self-consumption and self-sufficiency.
- Compares technology mixes (solar only, battery only, both) and pricing/policy scenarios for selling surplus power.

## Data

| Input | Default | Override |
|---|---|---|
| Consumption | Month × hour profile measured in a Danish house (car charging removed), scaled to 4,750 kWh/yr (latest 12 months) | Upload Eloverblik CSV (multi-year, hourly or 15-min); car charging in the data can be taken out and remodelled |
| Electric cars | 2 cars, 2 × 20,075 km/yr at 19 kWh/100 km on average (more in winter), calibrated to about 800 kWh/month of charging in Nov 2026, 11 kW charger, home 16–07 and weekends, solar-optimised smart charging, limited by the 3×25 A grid connection | Edit in the app |
| Solar | 13.5 kWp on a 12° roof facing 256° (WSW); PVGIS hourly data for Odder for that roof plus a grid of tilts/orientations, fetched at build time | Upload CSV of kWh per kWp |
| Spot prices | DK1/DK2 last full year from Energi Data Service, fetched at build time | Fetch any year live in the app, or upload CSV |
| Battery | 9.2 kWh usable LFP, 10 kW | Edit in the app |
| Tariffs | Year 1 = 2027. Dinel from 1 Jan 2027 (grid area 233, summer estimated), Energinet 2027 (10.5 øre), OK El Højt Forbrug (0 øre markup), elafgift 0.8 øre in 2027 then 72.7 øre, Tarifmodel 3.5 from 2028 (winter night ×1.25, winter peak ×0.85, estimated) | Edit in the app |

If the build-time download fails, the app falls back to synthetic profiles.

## Development

```sh
npm install
npm run dev          # local dev server
npm test             # unit tests (vitest)
npm run check        # svelte-check + tsc
npm run fetch-data   # download PVGIS + spot price data into public/data (needs internet)
npm run build:pages  # production build with the GitHub Pages base path
```

## Structure

- `src/lib/engine/` – pure TypeScript model: calendar, tariffs, sample data, hourly simulation, EV charging, finance, scenarios, CSV import.
- `src/lib/data/` – Energi Data Service and PVGIS clients (used by `scripts/fetch-data.ts` and the browser).
- `src/lib/components/` – UI components and SVG charts.
- `.github/workflows/deploy.yml` – check, test, fetch data, build and deploy to Pages on push to `main`.
