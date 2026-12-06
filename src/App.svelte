<script lang="ts">
  import { analyse, MONTH_LABELS, type Inputs } from './lib/engine';
  import { app } from './lib/state.svelte';
  import { fmtDkk, fmtKWh, fmtPct, fmtYears } from './lib/format';
  import NumberField from './lib/components/NumberField.svelte';
  import SeriesSource from './lib/components/SeriesSource.svelte';
  import ExtraLoads from './lib/components/ExtraLoads.svelte';
  import Kpis from './lib/components/Kpis.svelte';
  import MonthlyChart from './lib/components/MonthlyChart.svelte';
  import CashflowChart from './lib/components/CashflowChart.svelte';

  const s = app.settings;

  let result = $derived(analyse(app.inputs));

  let scenarios = $derived.by(() => {
    const base = app.inputs;
    const variant = (label: string, pv: boolean, bat: boolean) => {
      const inputs: Inputs = { ...base, pv: { ...base.pv, enabled: pv }, battery: { ...base.battery, enabled: bat } };
      return { label, r: analyse(inputs) };
    };
    return [variant('Solar only', true, false), variant('Battery only', false, true), variant('Solar + battery', true, true)];
  });

  let showTable = $state(false);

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
        description="Hourly kWh for one year. Eloverblik exports work directly (semicolon, decimal comma, 15-min or hourly)."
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
        {/if}
      </SeriesSource>
      <SeriesSource
        title="Solar production"
        description="Hourly kWh per installed kWp (e.g. PVGIS hourly export or inverter logs divided by kWp)."
        aggregation="sum"
        bind:upload={app.uploads.pv}
        current={app.pvPerKWp}
        csvName="pv_kwh_per_kwp"
      >
        {#if !app.uploads.pv}
          <NumberField label="Specific yield" bind:value={s.pvAnnualYield} unit="kWh/kWp/yr" step={10} min={0} hint="Typical Denmark: 900–1,000 for south-facing" />
        {/if}
      </SeriesSource>
      <SeriesSource
        title="Spot prices"
        description="Hourly spot price in DKK/kWh excl. VAT (DKK/MWh is detected and converted), e.g. from Energi Data Service."
        aggregation="mean"
        bind:upload={app.uploads.spot}
        current={app.spot}
        csvName="spot_dkk_per_kwh"
        detectPerMWh
      >
        {#if !app.uploads.spot}
          <NumberField label="Average spot price" bind:value={s.spotMean} unit="DKK/kWh" step={0.05} min={0} />
        {/if}
      </SeriesSource>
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
        <NumberField label="Discount rate" bind:value={s.investment.discountRate} unit="%" step={0.5} factor={100} />
        <NumberField label="Price escalation" bind:value={s.investment.priceEscalation} unit="%/yr" step={0.5} factor={100} />
      </div>
      <p class="note">Prices incl. VAT, as a private household pays them.</p>
    </div>

    <details class="card">
      <summary><h2>4. Tariffs & taxes</h2></summary>
      <p class="note">DKK/kWh excl. VAT. Defaults are indicative 2026 values; check your grid company's tariff sheet. Low 00–06, peak 17–21, high otherwise. Winter is Oct–Mar.</p>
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
        <NumberField label="Energinet tariffs" bind:value={s.tariffs.energinet} unit="DKK/kWh" step={0.01} />
        <NumberField label="Supplier markup" bind:value={s.tariffs.supplierMarkup} unit="DKK/kWh" step={0.01} />
        <NumberField label="Elafgift now" bind:value={s.tariffs.electricityTaxNow} unit="DKK/kWh" step={0.01} hint="Reduced to the EU minimum in 2026–2027" />
        <NumberField label="…for the first" bind:value={s.tariffs.electricityTaxNowYears} unit="years" step={1} min={0} />
        <NumberField label="Elafgift afterwards" bind:value={s.tariffs.electricityTaxLater} unit="DKK/kWh" step={0.01} hint="Assumed back at the 2025 level" />
        <NumberField label="VAT" bind:value={s.tariffs.vat} unit="%" step={1} factor={100} />
        <NumberField label="Export fee (supplier)" bind:value={s.tariffs.exportFee} unit="DKK/kWh" step={0.01} />
        <NumberField label="Export grid tariff" bind:value={s.tariffs.exportGridTariff} unit="DKK/kWh" step={0.01} />
      </div>
    </details>

    <button class="link reset" onclick={() => app.reset()}>Reset all inputs to defaults</button>
  </section>

  <section class="results">
    <Kpis r={result} />

    <div class="card">
      <h2>Compare scenarios</h2>
      <table>
        <thead>
          <tr><th></th><th>Investment</th><th>Savings yr 1</th><th>NPV</th><th>Payback</th><th>IRR</th></tr>
        </thead>
        <tbody>
          {#each scenarios as sc (sc.label)}
            <tr>
              <th>{sc.label}</th>
              <td>{fmtDkk(sc.r.capex)}</td>
              <td>{fmtDkk(sc.r.yearOneSavings)}</td>
              <td class:neg={sc.r.npv < 0}>{fmtDkk(sc.r.npv)}</td>
              <td>{fmtYears(sc.r.simplePaybackYears)}</td>
              <td>{sc.r.irr === null ? '–' : fmtPct(sc.r.irr)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
      <p class="note">Uses the sizes and prices above, switching each technology on or off.</p>
    </div>

    <div class="card">
      <h2>Cumulative cash flow</h2>
      <CashflowChart rows={result.cashflows} />
    </div>

    <div class="card">
      <div class="title-row">
        <h2>Monthly energy, year 1</h2>
        <button class="link" onclick={() => (showTable = !showTable)}>{showTable ? 'Show chart' : 'Show table'}</button>
      </div>
      {#if showTable}
        <table>
          <thead>
            <tr><th>Month</th><th>Consumption</th><th>Solar</th><th>Import</th><th>Export</th><th>Cost before</th><th>Cost after</th></tr>
          </thead>
          <tbody>
            {#each result.monthly as m (m.month)}
              <tr>
                <th>{MONTH_LABELS[m.month]}</th>
                <td>{fmtKWh(m.consumption)}</td>
                <td>{fmtKWh(m.pvProduction)}</td>
                <td>{fmtKWh(m.gridImport)}</td>
                <td>{fmtKWh(m.gridExport)}</td>
                <td>{fmtDkk(m.baselineCost)}</td>
                <td>{fmtDkk(m.scenarioCost)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      {:else}
        <MonthlyChart rows={result.monthly} />
      {/if}
    </div>

    <div class="card">
      <h2>Energy balance, year 1</h2>
      <dl class="balance">
        <dt>Consumption</dt><dd>{fmtKWh(result.energy.consumption)}</dd>
        <dt>Solar production</dt><dd>{fmtKWh(result.energy.pvProduction)}</dd>
        <dt>Solar used on site</dt><dd>{fmtKWh(result.energy.selfConsumed)}</dd>
        <dt>Grid import</dt><dd>{fmtKWh(result.energy.gridImport)}</dd>
        <dt>Grid export</dt><dd>{fmtKWh(result.energy.gridExport)}</dd>
        <dt>Battery discharge</dt><dd>{fmtKWh(result.energy.batteryThroughput)}</dd>
        <dt>Curtailed (negative prices)</dt><dd>{fmtKWh(result.energy.curtailed)}</dd>
      </dl>
    </div>

    <p class="note">
      Proof of concept. Sample data is synthetic (generated, not measured) and only meant to make the model work without uploads.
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
  .inputs {
    position: sticky;
    top: 12px;
    max-height: calc(100vh - 24px);
    overflow-y: auto;
    padding-right: 4px;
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
  .title-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    padding: 6px 8px;
    text-align: right;
    border-bottom: 1px solid var(--border);
    white-space: nowrap;
  }
  th:first-child {
    text-align: left;
  }
  thead th {
    color: var(--text-secondary);
    font-weight: 500;
  }
  td.neg {
    color: var(--critical);
  }
  .card:has(table) {
    overflow-x: auto;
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
    .inputs {
      position: static;
      max-height: none;
      overflow: visible;
    }
  }
</style>
