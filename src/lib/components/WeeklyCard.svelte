<script lang="ts">
  import { weeklyStats, type Result } from '../engine';
  import { fmtKWh, fmtNum } from '../format';
  import BarChart from './BarChart.svelte';
  import LineChart from './LineChart.svelte';

  let { r, spot, kWp }: { r: Result; spot: Float64Array; kWp: number } = $props();

  let rows = $derived(weeklyStats(r.flows.pvProduction, spot, r.importPrices));
  let weeks = $derived(rows.map((w) => `Wk ${w.week}`));
  const kr = (v: number) => `${fmtNum(v, 2)} kr/kWh`;
  let showTable = $state(false);
  let best = $derived(rows.reduce((a, w) => (w.pvKWh > a.pvKWh ? w : a), rows[0]));
  let dearest = $derived(rows.reduce((a, w) => (w.avgImport > a.avgImport ? w : a), rows[0]));
  let cheapest = $derived(rows.reduce((a, w) => (w.avgImport < a.avgImport ? w : a), rows[0]));
</script>

<div class="card">
  <div class="title-row">
    <h2>Solar and prices, week by week</h2>
    <button class="link" onclick={() => (showTable = !showTable)}>{showTable ? 'Show charts' : 'Show table'}</button>
  </div>
  <p class="lead">
    {#if kWp > 0}The best solar week (week {best.week}) gives {fmtKWh(best.pvKWh)}.{/if} Power costs most in week {dearest.week}
    ({kr(dearest.avgImport)} on average) and least in week {cheapest.week} ({kr(cheapest.avgImport)}).
  </p>
  {#if showTable}
    <table>
      <thead><tr><th>Week</th><th>Solar</th><th>Avg spot</th><th>Avg price paid</th><th>Daily gap, dearest − cheapest hour</th></tr></thead>
      <tbody>
        {#each rows as w (w.week)}
          <tr><th>{w.week}</th><td>{fmtKWh(w.pvKWh)}</td><td>{fmtNum(w.avgSpot, 2)}</td><td>{fmtNum(w.avgImport, 2)}</td><td>{fmtNum(w.avgDailySpread, 2)}</td></tr>
        {/each}
      </tbody>
    </table>
  {:else}
    {#if kWp > 0}
      <h3>Solar production, {fmtNum(kWp)} kWp</h3>
      <BarChart categories={weeks} series={[{ label: 'Solar', color: 'var(--series-2)', values: rows.map((w) => w.pvKWh) }]} unit="kWh" format={fmtKWh} labelEvery={4} ariaLabel="Weekly solar production in kWh" />
    {/if}
    <h3>Average prices</h3>
    <LineChart
      categories={weeks}
      series={[
        { label: 'Price you pay (incl. tariffs, tax, VAT)', color: 'var(--series-1)', values: rows.map((w) => w.avgImport) },
        { label: 'Spot price', color: 'var(--series-4)', values: rows.map((w) => w.avgSpot) },
        { label: 'Daily gap, dearest − cheapest hour', color: 'var(--series-3)', values: rows.map((w) => w.avgDailySpread) },
      ]}
      unit="kr/kWh"
      format={kr}
      labelEvery={4}
      ariaLabel="Weekly average prices in DKK per kWh"
    />
  {/if}
  <p class="note">Week 1 starts 1 January. Prices are year 1 (2027 tariffs and taxes) with the chosen spot price period.</p>
</div>

<style>
  h3 {
    margin: 4px 0 0;
    font-size: 14px;
    font-weight: 600;
  }
</style>
