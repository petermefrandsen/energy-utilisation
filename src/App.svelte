<script lang="ts">
  import { onMount } from 'svelte';
  import { analyse, type Scenario, type SizeRow } from './lib/engine';
  import type { WorkerRequest, WorkerResponse } from './lib/scenarioWorker';
  import { fetchSpotYear } from './lib/data/energidataservice';
  import { app } from './lib/state.svelte';
  import { fmtDkk, fmtInt, fmtKWh, fmtNum } from './lib/format';
  import NumberField from './lib/components/NumberField.svelte';
  import SeriesSource from './lib/components/SeriesSource.svelte';
  import ExtraLoads from './lib/components/ExtraLoads.svelte';
  import Kpis from './lib/components/Kpis.svelte';
  import MonthlyChart from './lib/components/MonthlyChart.svelte';
  import CashflowChart from './lib/components/CashflowChart.svelte';
  import EvCard from './lib/components/EvCard.svelte';
  import ScenarioTable from './lib/components/ScenarioTable.svelte';
  import YearTable from './lib/components/YearTable.svelte';
  import MonthValueTable from './lib/components/MonthValueTable.svelte';
  import SizeTable from './lib/components/SizeTable.svelte';
  import ConsumptionCard from './lib/components/ConsumptionCard.svelte';
  import WeeklyCard from './lib/components/WeeklyCard.svelte';
  import PotentialCard from './lib/components/PotentialCard.svelte';

  const s = app.settings;

  let result = $derived(analyse(app.inputs));

  // Scenario tables run many simulations, so recompute them shortly after inputs settle
  let techRows = $state<Scenario[]>([]);
  let policyRows = $state<Scenario[]>([]);
  let yearRows = $state<{ year: number; label: string; rows: Scenario[] }[]>([]);
  let sizeRows = $state<SizeRow[]>([]);
  const worker = new Worker(new URL('./lib/scenarioWorker.ts', import.meta.url), { type: 'module' });
  let requestId = 0;
  worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
    if (e.data.id !== requestId) return; // stale
    techRows = e.data.techRows;
    policyRows = e.data.policyRows;
    if (e.data.sizeRows.length) sizeRows = e.data.sizeRows;
    if (e.data.yearRows.length || !yearsPending) yearRows = e.data.yearRows;
  };
  let yearsPending = false;
  $effect(() => {
    const inputs = app.inputs;
    const years = app.uploads.spot
      ? []
      : app.spotEntries.filter((e) => app.files[e.file]).map((e) => ({ year: e.year, label: e.label ?? String(e.year), spot: app.files[e.file] }));
    const t = setTimeout(() => {
      yearsPending = years.length > 0;
      worker.postMessage({ id: ++requestId, inputs, years } satisfies WorkerRequest);
    }, 250);
    return () => clearTimeout(t);
  });

  onMount(() => {
    app.loadManifest();
  });
  $effect(() => {
    for (const e of app.pvFilesWanted) app.ensureFile(e.file);
    for (const e of app.spotEntries) app.ensureFile(e.file);
  });

  let liveYear = $state(new Date().getFullYear() - 1);
  let liveStatus = $state('');
  async function fetchLive() {
    liveStatus = 'Fetching…';
    try {
      const values = await fetchSpotYear(s.spotArea, liveYear);
      app.uploads.spot = { fileName: `Energi Data Service, ${s.spotArea} ${liveYear}`, series: Float64Array.from(values), warnings: [] };
      liveStatus = '';
    } catch (e) {
      liveStatus = `Could not fetch: ${(e as Error).message}`;
    }
  }

  /** PVGIS azimuth (0 = south, 90 = west) to a compass label */
  function facing(aspect: number): string {
    const names: Record<number, string> = { [-90]: 'East', [-45]: 'South-east', 0: 'South', 45: 'South-west', 90: 'West' };
    if (names[aspect]) return names[aspect];
    const deg = (aspect + 180 + 360) % 360;
    const points = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
    return `${points[Math.round(deg / 22.5) % 16]} (${deg}°)`;
  }
  let tilts = $derived([...new Set((app.manifest?.pv ?? []).map((e) => e.angle))].sort((a, b) => a - b));
  let aspects = $derived([...new Set((app.manifest?.pv ?? []).map((e) => e.aspect))].sort((a, b) => a - b));

  /** Plain-language verdict from the technology comparison */
  let answer = $derived.by(() => {
    if (!techRows.length) return '';
    const by = (l: string) => techRows.find((x) => x.label === l)?.r;
    const solar = by('Solar only');
    const bat = by('Battery only');
    const both = by('Solar + battery');
    if (!solar || !bat || !both) return '';
    const kr = (v: number) => fmtDkk(v);
    const verdict = (r: typeof solar) => (r.npv >= 0 ? `pays off (net value ${kr(r.npv)}, payback ${fmtNum(r.simplePaybackYears ?? 0)} years)` : `does not pay off (net value ${kr(r.npv)})`);
    const best = [
      ['solar panels alone', solar],
      ['a battery alone', bat],
      ['solar panels with a battery', both],
    ].sort((a, b) => (b[1] as typeof solar).npv - (a[1] as typeof solar).npv)[0];
    return [
      `<b>Best: ${best[0]}.</b>`,
      `Solar alone ${verdict(solar)}.`,
      `Adding the ${fmtNum(s.battery.capacityKWh)} kWh battery ${both.npv > solar.npv ? `adds ${kr(both.npv - solar.npv)}` : `costs ${kr(solar.npv - both.npv)} more than it saves`}.`,
      `A battery without solar ${verdict(bat)}.`,
    ].join(' ');
  });

  $effect(() => {
    // Persist settings whenever they change
    JSON.stringify(app.settings);
    app.save();
  });
</script>

<header>
  <div class="wrap">
    <h1>Energy investment business case</h1>
    <p>Estimate savings, payback and NPV for solar panels and batteries using hourly consumption, production and price data. Danish defaults (DKK, spot price, net tariffs, elafgift).</p>
  </div>
</header>

<main class="wrap">
  <section class="inputs">
    <div class="card">
      <h2>1. Data</h2>
      <SeriesSource
        title="Consumption"
        description="Hourly kWh for the house. Eloverblik exports work directly: multi-year files use the latest 12 months. Without an upload, a measured Danish house profile is used."
        aggregation="sum"
        bind:upload={app.uploads.consumption}
        current={app.baseConsumption}
        csvName="consumption_kwh"
      >
        {#if !app.uploads.consumption || s.scaleUploadedConsumption}
          <NumberField label="Annual consumption" bind:value={s.consumptionAnnualKWh} unit="kWh/yr" step={100} min={0} />
        {/if}
        {#if app.uploads.consumption}
          <label class="check"><input type="checkbox" bind:checked={s.scaleUploadedConsumption} /> Scale uploaded profile to an annual total</label>
          <label class="check"><input type="checkbox" bind:checked={s.uploadIncludesEv} /> Data includes car charging: take it out and model the cars below</label>
          {#if s.uploadIncludesEv && app.uploadEvSplit}
            <p class="note">Found {fmtKWh(app.uploadEvSplit.evKWh)} of likely car charging (hours above 2.5 kWh) in the uploaded year. The house load without it is {fmtKWh(app.baseConsumption.reduce((a, b) => a + b, 0))}.</p>
          {/if}
        {/if}
      </SeriesSource>
      <SeriesSource
        title="Solar production"
        description="Hourly kWh per installed kWp. Defaults to PVGIS satellite data for Odder, including the house's west-facing 12° roof (256° compass). Upload inverter logs (divided by kWp) to override."
        aggregation="sum"
        bind:upload={app.uploads.pv}
        current={app.pvPerKWp}
        csvName="pv_kwh_per_kwp"
        sourceLabel={app.pvSourceLabel}
      >
        {#if !app.uploads.pv}
          <div class="grid">
            <label class="select">
              <span>Tilt</span>
              <select bind:value={s.pvAngle}>
                {#each tilts.length ? tilts : [12, 15, 30, 45] as a (a)}<option value={a}>{a}°</option>{/each}
              </select>
            </label>
            <label class="select">
              <span>Facing</span>
              <select bind:value={s.pvAspect} disabled={s.pvEastWest}>
                {#each aspects.length ? aspects : [-90, -45, 0, 45, 76, 90] as a (a)}<option value={a}>{facing(a)}</option>{/each}
              </select>
            </label>
          </div>
          <label class="check"><input type="checkbox" bind:checked={s.pvEastWest} /> Split east/west</label>
          {#if !app.manifest?.pv.length}
            <NumberField label="Specific yield (synthetic profile)" bind:value={s.pvAnnualYield} unit="kWh/kWp/yr" step={10} min={0} hint="Typical Denmark: 900–1,000 for south-facing" />
          {/if}
        {/if}
      </SeriesSource>
      <SeriesSource
        title="Spot prices"
        description="Hourly spot price in DKK/kWh excl. VAT. Fetch any year live from Energi Data Service, or upload a CSV (DKK/MWh is detected and converted)."
        aggregation="mean"
        bind:upload={app.uploads.spot}
        current={app.spot}
        csvName="spot_dkk_per_kwh"
        detectPerMWh
        sourceLabel={app.spotSourceLabel}
      >
        <div class="grid">
          <label class="select">
            <span>Price area</span>
            <select bind:value={s.spotArea}>
              <option value="DK1">DK1 (Jutland, Funen)</option>
              <option value="DK2">DK2 (Zealand)</option>
            </select>
          </label>
          {#if app.spotEntries.length > 1 && !app.uploads.spot}
            <label class="select">
              <span>Price year</span>
              <select bind:value={s.spotYear}>
                <option value={0}>Latest ({app.spotEntries[0].label ?? app.spotEntries[0].year})</option>
                {#each app.spotEntries as e (e.file)}<option value={e.year}>{e.label ?? e.year} (avg {e.mean.toFixed(2)} kr/kWh)</option>{/each}
              </select>
            </label>
          {/if}
          <div class="live">
            <NumberField label="Fetch other year" bind:value={liveYear} step={1} min={2015} max={2030} />
            <button class="button" onclick={fetchLive}>Fetch</button>
          </div>
        </div>
        {#if liveStatus}<p class="note">{liveStatus}</p>{/if}
        {#if !app.uploads.spot && !app.spotFileWanted}
          <NumberField label="Average spot price (synthetic)" bind:value={s.spotMean} unit="DKK/kWh" step={0.05} min={0} />
        {/if}
      </SeriesSource>
      <EvCard bind:ev={s.ev} bind:tariffs={s.tariffs} load={result.ev} />
      <ExtraLoads bind:loads={s.extraLoads} />
    </div>

    <div class="card">
      <h2>2. Technology</h2>
      <label class="toggle"><input type="checkbox" bind:checked={s.pv.enabled} /> Solar panels</label>
      {#if s.pv.enabled}
        <div class="grid">
          <NumberField label="Size" bind:value={s.pv.kWp} unit="kWp" step={0.5} min={0} />
          <NumberField label="Degradation" bind:value={s.pv.degradation} unit="%/yr" step={0.1} factor={100} />
        </div>
      {/if}
      <label class="toggle"><input type="checkbox" bind:checked={s.battery.enabled} /> Battery</label>
      {#if s.battery.enabled}
        <div class="grid">
          <NumberField label="Usable capacity" bind:value={s.battery.capacityKWh} unit="kWh" step={0.5} min={0} />
          <NumberField label="Max power" bind:value={s.battery.powerKW} unit="kW" step={0.5} min={0} />
          <NumberField label="Round-trip efficiency" bind:value={s.battery.roundTripEfficiency} unit="%" step={1} factor={100} />
        </div>
        <label class="check"><input type="checkbox" bind:checked={s.battery.gridArbitrage} /> Also charge from grid in cheap hours (simple price arbitrage)</label>
        <label class="check"><input type="checkbox" bind:checked={s.battery.coverCars} /> Let the battery also charge the cars</label>
        <p class="note">Off by default: the battery then only covers the house's own use, and the cars charge from the grid or solar in cheap hours.</p>
      {/if}
    </div>

    <div class="card">
      <h2>3. Investment & finance</h2>
      <div class="grid">
        <NumberField label="Solar price" bind:value={s.investment.pvCostPerKWp} unit="DKK/kWp" step={500} min={0} />
        <NumberField label="Battery price" bind:value={s.investment.batteryCostPerKWh} unit="DKK/kWh" step={250} min={0} />
        <NumberField label="Fixed installation" bind:value={s.investment.fixedInstallCost} unit="DKK" step={1000} min={0} />
        <NumberField label="Operation & maintenance" bind:value={s.investment.yearlyOandM} unit="DKK/yr" step={100} min={0} />
        <NumberField label="Inverter replacement" bind:value={s.investment.inverterReplacementCost} unit="DKK" step={1000} min={0} />
        <NumberField label="…in year" bind:value={s.investment.inverterReplacementYear} unit="(0 = none)" step={1} min={0} />
        <NumberField label="Lifetime" bind:value={s.investment.lifetimeYears} unit="years" step={1} min={1} max={50} />
        <NumberField label="Battery life" bind:value={s.investment.batteryLifetimeYears!} unit="years (0 = never replaced)" step={1} min={0} />
        <NumberField label="Battery replacement price" bind:value={s.investment.batteryReplacementShare!} unit="% of today's" step={5} factor={100} />
        <NumberField label="Discount rate" bind:value={s.investment.discountRate} unit="%" step={0.5} factor={100} />
        <NumberField label="Price escalation" bind:value={s.investment.priceEscalation} unit="%/yr" step={0.5} factor={100} />
      </div>
      <p class="note">Prices incl. VAT, as a private household pays them.</p>
    </div>

    <details class="card">
      <summary><h2>4. Tariffs & taxes</h2></summary>
      <p class="note">DKK/kWh excl. VAT. Defaults are Dinel's tariffs from 1 January 2027 (grid area 233); summer 2027 is estimated. Year 1 of the calculation is 2027. Low 00–06, peak 17–21, high otherwise. Winter is Oct–Mar.</p>
      <div class="grid three">
        <span></span><span class="col">Low</span><span class="col">High</span><span class="col">Peak</span>
        <span class="row">Winter</span>
        <NumberField label="" bind:value={s.tariffs.winter.low} step={0.01} />
        <NumberField label="" bind:value={s.tariffs.winter.high} step={0.01} />
        <NumberField label="" bind:value={s.tariffs.winter.peak} step={0.01} />
        <span class="row">Summer</span>
        <NumberField label="" bind:value={s.tariffs.summer.low} step={0.01} />
        <NumberField label="" bind:value={s.tariffs.summer.high} step={0.01} />
        <NumberField label="" bind:value={s.tariffs.summer.peak} step={0.01} />
      </div>
      <div class="grid">
        <NumberField label="Energinet tariffs" bind:value={s.tariffs.energinet} unit="DKK/kWh" step={0.01} hint="2027: system 4.9 + net 5.6 øre" />
        <NumberField label="Supplier markup" bind:value={s.tariffs.supplierMarkup} unit="DKK/kWh" step={0.01} />
        <NumberField label="Elafgift now" bind:value={s.tariffs.electricityTaxNow} unit="DKK/kWh" step={0.01} hint="0.8 øre (EU minimum) in 2026–2027" />
        <NumberField label="…for the first" bind:value={s.tariffs.electricityTaxNowYears} unit="years" step={1} min={0} />
        <NumberField label="Elafgift afterwards" bind:value={s.tariffs.electricityTaxLater} unit="DKK/kWh" step={0.01} hint="Current law: back from 2028 (~72.7 øre)" />
        <NumberField label="VAT" bind:value={s.tariffs.vat} unit="%" step={1} factor={100} />
      </div>
      {#if s.tariffs.nextModel}
        <h3>New tariff model (Tarifmodel 3.5)</h3>
        <p class="note">Proposed from 1 January 2028: winter nights a bit dearer, the winter peak 17–21 a bit cheaper. Prices are not published yet, so the factors are estimates.</p>
        <div class="grid">
          <label class="check"><input type="checkbox" bind:checked={s.tariffs.nextModel.enabled} /> Use the new model</label>
          <NumberField label="From year" bind:value={s.tariffs.nextModel.fromYear} step={1} min={1} hint="Year 2 = 2028" />
          <NumberField label="Winter night factor" bind:value={s.tariffs.nextModel.winterLowFactor} step={0.05} />
          <NumberField label="Winter peak factor" bind:value={s.tariffs.nextModel.winterPeakFactor} step={0.05} />
        </div>
      {/if}
      <h3>Selling surplus power</h3>
      <div class="grid">
        <label class="select">
          <span>Price model</span>
          <select bind:value={s.tariffs.exportMode}>
            <option value="spot">Spot price minus fees</option>
            <option value="fixed">Fixed price</option>
          </select>
        </label>
        {#if s.tariffs.exportMode === 'fixed'}
          <NumberField label="Fixed export price" bind:value={s.tariffs.exportFixedPrice} unit="DKK/kWh" step={0.05} />
        {:else}
          <NumberField label="Supplier fee" bind:value={s.tariffs.exportFee} unit="DKK/kWh" step={0.01} />
        {/if}
        <NumberField label="Feed-in tariffs" bind:value={s.tariffs.exportGridTariff} unit="DKK/kWh" step={0.001} hint="Energinet 2027: indfødningstarif 0.50 + balancetarif 0.42 øre" />
        <NumberField label="Extra producer tariff" bind:value={s.tariffs.exportExtraTariff} unit="DKK/kWh" step={0.01} hint="Not adopted; use to test a future tariff" />
        <NumberField label="Producer subscriptions" bind:value={s.tariffs.exportYearlyFees} unit="DKK/yr" step={10} hint="Estimate: grid production subscription plus any supplier fee" />
      </div>
      <p class="note">Private households sell without VAT. Exports are curtailed in hours where the price after fees is negative.</p>
    </details>

    <button class="link reset" onclick={() => app.reset()}>Reset all inputs to defaults</button>
  </section>

  <section class="results">
    <div class="card answer">
      <h2>The short answer</h2>
      {#if answer}
        <p class="lead">{@html answer}</p>
      {:else}
        <p class="note">Calculating…</p>
      {/if}
    </div>

    <Kpis r={result} />

    <ConsumptionCard r={result} cars={s.ev.enabled ? (s.ev.cars ?? []) : []} />

    <WeeklyCard r={result} spot={app.spot} kWp={s.pv.enabled ? s.pv.kWp : 0} />

    <PotentialCard r={result} battery={s.battery} batteryOnly={techRows.find((x) => x.label === 'Battery only')} />

    <div class="card">
      <h2>Compare technologies</h2>
      <ScenarioTable rows={techRows} showDescription />
      <p class="note">Uses the sizes and prices on the left, switching each technology on or off. The battery never sells to the grid.</p>
    </div>

    {#if sizeRows.length}
      <div class="card">
        <h2>Battery size</h2>
        <SizeTable rows={sizeRows} pricePerKWh={s.investment.batteryCostPerKWh} />
        <p class="note">
          Capacity in kWh is how much the battery stores; power in kW is how fast it can charge or discharge. Power here is
          at least {fmtNum(s.battery.powerKW)} kW or a third of the capacity. Battery price {fmtInt(s.investment.batteryCostPerKWh)} kr/kWh as set under
          Investment.
        </p>
      </div>
    {/if}

    <details class="card more">
      <summary><h2>More detail</h2></summary>

      {#if techRows.length}
        <h3>Where the savings come from, month by month</h3>
        <MonthValueTable rows={techRows} />
        <p class="note">Savings in year 1 compared with buying everything from the grid. "Battery on top of solar" is what the battery adds when you already have solar panels.</p>
      {/if}

      {#if yearRows.length > 1}
        <h3>Same setup, actual prices from each year</h3>
        <YearTable rows={yearRows} />
        <p class="note">Actual hourly {s.spotArea} spot prices from Energi Data Service, with today's tariffs and taxes, repeated over the whole lifetime.</p>
      {/if}

      <h3>Pricing and policy scenarios</h3>
      <ScenarioTable rows={policyRows} showDescription />
      <p class="note">Surplus is sold at spot price minus supplier fee and small Energinet feed-in tariffs; self-consumed power avoids spot, tariffs, elafgift and VAT. Elafgift is 0.8 øre in 2027 and returns in 2028 unless extended.</p>

      <h3>Cumulative cash flow</h3>
      <CashflowChart rows={result.cashflows} />

      <h3>Monthly energy, year 1</h3>
      <MonthlyChart rows={result.monthly} />

      <h3>Energy balance, year 1</h3>
      <dl class="balance">
        <dt>Consumption</dt><dd>{fmtKWh(result.energy.consumption)}</dd>
        <dt>Solar production</dt><dd>{fmtKWh(result.energy.pvProduction)}</dd>
        <dt>Solar used on site</dt><dd>{fmtKWh(result.energy.selfConsumed)}</dd>
        <dt>Grid import</dt><dd>{fmtKWh(result.energy.gridImport)}</dd>
        <dt>Grid export</dt><dd>{fmtKWh(result.energy.gridExport)}</dd>
        <dt>Battery discharge</dt><dd>{fmtKWh(result.energy.batteryThroughput)}</dd>
        <dt>Curtailed (negative prices or grid limit)</dt><dd>{fmtKWh(result.energy.curtailed)}</dd>
        <dt>Electric car charging</dt><dd>{fmtKWh(result.ev?.annualKWh ?? 0)}</dd>
        <dt>Peak grid import</dt><dd>{fmtNum(result.energy.peakImportKW)} kW of {fmtNum(s.tariffs.gridConnectionKW)} kW</dd>
        <dt>Hours over grid connection</dt><dd>{result.energy.hoursAtGridLimit}</dd>
      </dl>
    </details>

    <p class="note">
      Proof of concept. Without uploads the app uses PVGIS solar data for Odder and Energi Data Service spot prices when they were bundled at build time, otherwise synthetic (generated, not measured) profiles. Consumption defaults to a month-by-hour profile from a real Danish house until you upload your own Eloverblik export.
      The model simulates every hour of one year, repeats it over the lifetime with panel degradation and price escalation,
      and ignores fixed subscription fees that are the same with and without the investment.
    </p>
  </section>
</main>

<style>
  .wrap {
    max-width: 1240px;
    margin: 0 auto;
    padding: 0 20px;
  }
  header {
    padding: 28px 0 18px;
  }
  h1 {
    margin: 0 0 6px;
    font-size: 26px;
  }
  header p {
    margin: 0;
    color: var(--text-secondary);
    max-width: 760px;
  }
  main {
    display: grid;
    grid-template-columns: minmax(340px, 440px) 1fr;
    gap: 20px;
    align-items: start;
    padding-bottom: 48px;
  }
  .inputs,
  .results {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
  }
  .card {
    background: var(--surface-1);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  h2 {
    margin: 0;
    font-size: 17px;
  }
  summary {
    cursor: pointer;
    list-style: none;
  }
  summary h2 {
    display: inline;
  }
  summary::before {
    content: '▸ ';
    color: var(--text-secondary);
  }
  details[open] summary::before {
    content: '▾ ';
  }
  details[open] {
    gap: 10px;
  }
  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .grid.three {
    grid-template-columns: 60px repeat(3, 1fr);
    align-items: end;
  }
  .col {
    font-size: 12px;
    color: var(--text-secondary);
  }
  .row {
    font-size: 13px;
    padding-bottom: 8px;
  }
  h3 {
    margin: 4px 0 0;
    font-size: 15px;
  }
  .select {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 13px;
  }
  .select span {
    color: var(--text-secondary);
  }
  select {
    padding: 6px 8px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--surface-1);
    color: var(--text-primary);
    font: inherit;
  }
  .live {
    display: flex;
    gap: 6px;
    align-items: end;
  }
  .live .button {
    padding: 6px 10px;
  }
  .toggle {
    font-weight: 600;
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .check {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 13px;
  }
  .note {
    margin: 0;
    font-size: 12px;
    color: var(--text-secondary);
  }
  .reset {
    align-self: flex-start;
  }
  .answer {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .more h3 {
    margin: 14px 0 0;
  }
  .balance {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 4px 16px;
    margin: 0;
    font-size: 14px;
  }
  .balance dt {
    color: var(--text-secondary);
  }
  .balance dd {
    margin: 0;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 900px) {
    main {
      grid-template-columns: 1fr;
    }
  }
</style>
