<script lang="ts">
  import { consumptionBreakdown, MONTH_LABELS, type CarConfig, type Result } from '../engine';
  import { fmtKWh } from '../format';
  import BarChart from './BarChart.svelte';

  let { r, cars }: { r: Result; cars: CarConfig[] } = $props();

  let carList = $derived(r.ev && cars.length ? cars : r.ev ? [{ name: 'Cars', annualKm: 1 }] : []);
  let b = $derived(consumptionBreakdown(r.loads.house, r.loads.ev, carList));
  const carColors = ['var(--series-3)', 'var(--series-4)', 'var(--series-2)'];
  let series = $derived([
    { label: 'House', color: 'var(--series-1)', values: b.months.map((m) => m.house) },
    ...carList.map((c, k) => ({ label: c.name || `Car ${k + 1}`, color: carColors[k % carColors.length], values: b.months.map((m) => m.perCar[k]) })),
  ]);
  let showTable = $state(false);
  const share = (v: number) => (b.year.total > 0 ? Math.round((v / b.year.total) * 100) : 0);
</script>

<div class="card">
  <div class="title-row">
    <h2>Your consumption</h2>
    <button class="link" onclick={() => (showTable = !showTable)}>{showTable ? 'Show chart' : 'Show table'}</button>
  </div>
  <div class="tiles">
    <div class="tile"><span class="k">Total per year</span><span class="v">{fmtKWh(b.year.total)}</span></div>
    <div class="tile"><span class="k"><i style:background="var(--series-1)"></i>House</span><span class="v">{fmtKWh(b.year.house)}</span><span class="s">{share(b.year.house)} %</span></div>
    {#if carList.length}
      <div class="tile"><span class="k">Cars together</span><span class="v">{fmtKWh(b.year.cars)}</span><span class="s">{share(b.year.cars)} %</span></div>
      {#if carList.length > 1}
        {#each carList as c, k (k)}
          <div class="tile"><span class="k"><i style:background={carColors[k % carColors.length]}></i>{c.name || `Car ${k + 1}`}</span><span class="v">{fmtKWh(b.year.perCar[k])}</span><span class="s">{c.annualKm.toLocaleString('da-DK')} km</span></div>
        {/each}
      {/if}
    {/if}
  </div>
  {#if showTable}
    <table>
      <thead>
        <tr><th>Month</th><th>House</th>{#each carList as c, k (k)}<th>{c.name || `Car ${k + 1}`}</th>{/each}<th>Total</th></tr>
      </thead>
      <tbody>
        {#each b.months as m (m.month)}
          <tr>
            <th>{MONTH_LABELS[m.month]}</th>
            <td>{fmtKWh(m.house)}</td>
            {#each m.perCar as v, k (k)}<td>{fmtKWh(v)}</td>{/each}
            <td>{fmtKWh(m.total)}</td>
          </tr>
        {/each}
        <tr class="sum">
          <th>Year</th>
          <td>{fmtKWh(b.year.house)}</td>
          {#each b.year.perCar as v, k (k)}<td>{fmtKWh(v)}</td>{/each}
          <td>{fmtKWh(b.year.total)}</td>
        </tr>
      </tbody>
    </table>
  {:else}
    <BarChart categories={MONTH_LABELS} {series} unit="kWh" format={fmtKWh} ariaLabel="Monthly consumption, house and each car, kWh" />
  {/if}
  <p class="note">
    A full year with today's driving. The house is measured (or the default profile); car charging is modelled from the km per car
    and scheduled in the cheapest hours. Car energy is split by each car's km, because the charger can't tell the cars apart.
  </p>
</div>

<style>
  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
    gap: 8px;
  }
  .tile {
    background: var(--surface-2);
    border-radius: 8px;
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .k {
    font-size: 12px;
    color: var(--text-secondary);
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .k i {
    width: 10px;
    height: 10px;
    border-radius: 2px;
    display: inline-block;
  }
  .v {
    font-size: 18px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .s {
    font-size: 12px;
    color: var(--text-secondary);
  }
  tr.sum th,
  tr.sum td {
    font-weight: 600;
  }
</style>
