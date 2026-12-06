<script lang="ts">
  import type { Scenario } from '../engine';
  import { fmtDkk, fmtNum } from '../format';

  let { rows }: { rows: { year: number; rows: Scenario[] }[] } = $props();
  let labels = $derived(rows[0]?.rows.map((r) => r.label) ?? []);
</script>

<div class="scroll">
  <table>
    <thead>
      <tr>
        <th rowspan="2">Price year</th>
        {#each labels as l (l)}<th colspan="3" class="group">{l}</th>{/each}
      </tr>
      <tr>
        {#each labels as l (l)}<th>Savings yr 1</th><th>NPV</th><th>Payback</th>{/each}
      </tr>
    </thead>
    <tbody>
      {#each rows as y (y.year)}
        <tr>
          <th>{y.year}</th>
          {#each y.rows as sc (sc.label)}
            <td>{fmtDkk(sc.r.yearOneSavings)}</td>
            <td class:neg={sc.r.npv < 0}>{fmtDkk(sc.r.npv)}</td>
            <td>{sc.r.simplePaybackYears === null ? '–' : `${fmtNum(sc.r.simplePaybackYears)} yr`}</td>
          {/each}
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
    border-bottom: 1px solid var(--border);
  }
  td.neg {
    color: var(--critical);
  }
</style>
