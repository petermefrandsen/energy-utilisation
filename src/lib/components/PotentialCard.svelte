<script lang="ts">
  import { MONTH_LABELS, savingPotential, type BatteryConfig, type Result, type Scenario } from '../engine';
  import { fmtDkk, fmtKWh, fmtNum } from '../format';
  import BarChart from './BarChart.svelte';

  let { r, battery, batteryOnly }: { r: Result; battery: BatteryConfig; batteryOnly: Scenario | undefined } = $props();

  let p = $derived(savingPotential(r.loads.house, r.importPrices, battery));
  let showTable = $state(false);
  let simulated = $derived(batteryOnly?.r.yearOneSavings ?? null);
</script>

<div class="card">
  <div class="title-row">
    <h2>What a battery can save from cheap and dear hours</h2>
    <button class="link" onclick={() => (showTable = !showTable)}>{showTable ? 'Show chart' : 'Show table'}</button>
  </div>
  <p class="lead">
    Prices differ by {fmtNum(p.year.avgSpread, 2)} kr/kWh between the dearest and cheapest hour on an average day. A full
    {fmtNum(battery.capacityKWh)} kWh battery moved every day would be worth about <b>{fmtDkk(p.year.theoretical)}</b> a year.
    But the battery only covers the house's own use: in the 4 dearest hours of a day the house uses about
    <b>{fmtNum(p.year.peakLoadPerDay)} kWh</b>, and at most {fmtNum(battery.powerKW)} kW at a time. So it can move about
    {fmtNum(p.year.shiftedPerDay)} kWh a day, worth at most <b>{fmtDkk(p.year.withLoadLimit)}</b> a year.
    {#if simulated !== null}The hour-by-hour simulation, without knowing tomorrow's prices, saves {fmtDkk(simulated)} with the battery alone.{/if}
  </p>
  {#if showTable}
    <table>
      <thead>
        <tr><th>Month</th><th>Daily gap</th><th>House use in 4 dearest hours</th><th>Battery can move</th><th>Full battery every day</th><th>Limited by house use</th></tr>
        <tr><th></th><th>kr/kWh</th><th>kWh/day</th><th>kWh/day</th><th>kr/month</th><th>kr/month</th></tr>
      </thead>
      <tbody>
        {#each p.months as m (m.month)}
          <tr>
            <th>{MONTH_LABELS[m.month]}</th>
            <td>{fmtNum(m.avgSpread, 2)}</td>
            <td>{fmtNum(m.peakLoadPerDay)}</td>
            <td>{fmtNum(m.shiftedPerDay)}</td>
            <td>{fmtDkk(m.theoretical)}</td>
            <td>{fmtDkk(m.withLoadLimit)}</td>
          </tr>
        {/each}
        <tr class="sum">
          <th>Year</th>
          <td>{fmtNum(p.year.avgSpread, 2)}</td>
          <td>{fmtNum(p.year.peakLoadPerDay)}</td>
          <td>{fmtNum(p.year.shiftedPerDay)}</td>
          <td>{fmtDkk(p.year.theoretical)}</td>
          <td>{fmtDkk(p.year.withLoadLimit)}</td>
        </tr>
      </tbody>
    </table>
  {:else}
    <BarChart
      categories={MONTH_LABELS}
      series={[{ label: 'Saving limited by house use', color: 'var(--series-1)', values: p.months.map((m) => m.withLoadLimit) }]}
      unit="kr"
      format={fmtDkk}
      ariaLabel="Most a battery can save per month from price differences, limited by the house's own use"
    />
    <p class="note">Full battery every day, if the house could always use it: {p.months.map((m) => `${MONTH_LABELS[m.month]} ${Math.round(m.theoretical)}`).join(' · ')} kr.</p>
  {/if}
  <p class="note">
    Best case with perfect knowledge of each day's prices, one charge and discharge a day, {fmtNum(battery.roundTripEfficiency * 100, 1)} % round trip,
    and no selling to the grid. Only the house's own load counts (lighting, cooking, fridge, TV, computers): the cars already charge in
    cheap hours, so the battery has nothing to gain there. Prices incl. tariffs, elafgift and VAT for year 1 ({fmtKWh(p.year.shiftedPerDay * 365)} moved a year).
  </p>
</div>

<style>
  tr.sum th,
  tr.sum td {
    font-weight: 600;
  }
</style>
