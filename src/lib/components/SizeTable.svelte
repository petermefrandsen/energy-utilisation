<script lang="ts">
  import type { SizeRow } from '../engine';
  import { fmtInt, fmtKWh, fmtNum, fmtPct } from '../format';

  let { rows, pricePerKWh }: { rows: SizeRow[]; pricePerKWh: number } = $props();
  const pb = (v: number | null) => (v === null ? 'no payback' : `${fmtNum(v)} yr`);
</script>

<div class="scroll">
  <table>
    <thead>
      <tr>
        <th rowspan="2">Battery</th>
        <th rowspan="2">Price</th>
        <th colspan="2" class="group">Battery only</th>
        <th colspan="4" class="group">With solar</th>
      </tr>
      <tr>
        <th>NPV</th><th>Savings yr 1</th>
        <th>NPV</th><th>Savings yr 1</th><th>Self-sufficiency</th><th>Cars from battery</th>
      </tr>
    </thead>
    <tbody>
      {#each rows as r (r.capacityKWh)}
        <tr>
          <th>{r.capacityKWh} kWh</th>
          <td>{fmtInt(r.capacityKWh * pricePerKWh)} kr.</td>
          <td class:neg={r.batteryOnly.r.npv < 0}>{fmtInt(r.batteryOnly.r.npv)} kr.<small>{pb(r.batteryOnly.r.simplePaybackYears)}</small></td>
          <td>{fmtInt(r.batteryOnly.r.yearOneSavings)} kr.</td>
          <td class:neg={r.withSolar.r.npv < 0}>{fmtInt(r.withSolar.r.npv)} kr.<small>{pb(r.withSolar.r.simplePaybackYears)}</small></td>
          <td>{fmtInt(r.withSolar.r.yearOneSavings)} kr.</td>
          <td>{fmtPct(r.withSolar.r.selfSufficiencyRatio)}</td>
          <td>{r.withSolar.r.ev ? fmtKWh(r.withSolar.r.ev.fromBatteryKWh) : '–'}</td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .scroll {
    overflow-x: auto;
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
    vertical-align: top;
  }
  tbody th,
  thead tr:first-child th:first-child {
    text-align: left;
  }
  thead th {
    color: var(--text-secondary);
    font-weight: 500;
  }
  th.group {
    text-align: center;
    color: var(--text-primary);
  }
  small {
    display: block;
    color: var(--text-secondary);
    font-size: 11px;
  }
  .neg {
    color: var(--critical);
  }
</style>
