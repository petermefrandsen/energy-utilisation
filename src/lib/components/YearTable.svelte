<script lang="ts">
  import type { Scenario } from '../engine';
  import { fmtInt, fmtNum } from '../format';

  let { rows }: { rows: { year: number; label: string; rows: Scenario[] }[] } = $props();
  let labels = $derived(rows[0]?.rows.map((r) => r.label) ?? []);
</script>

<div class="scroll">
  <table>
    <thead>
      <tr>
        <th>Prices from</th>
        {#each labels as l (l)}<th>{l}</th>{/each}
      </tr>
    </thead>
    <tbody>
      {#each rows as y (y.label)}
        <tr>
          <th>{y.label}</th>
          {#each y.rows as sc (sc.label)}
            <td>
              <span class:neg={sc.r.npv < 0}>{fmtInt(sc.r.npv)} kr.</span>
              <small>{fmtInt(sc.r.yearOneSavings)} kr./yr · {sc.r.simplePaybackYears === null ? 'no payback' : `${fmtNum(sc.r.simplePaybackYears)} yr`}</small>
            </td>
          {/each}
        </tr>
      {/each}
    </tbody>
  </table>
</div>
<p class="legend">Each cell: NPV, then year-1 savings and payback.</p>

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
  th:first-child {
    text-align: left;
    white-space: normal;
    max-width: 180px;
  }
  thead th {
    color: var(--text-secondary);
    font-weight: 500;
  }
  small {
    display: block;
    color: var(--text-secondary);
    font-size: 11px;
  }
  .neg {
    color: var(--critical);
  }
  .legend {
    margin: 0;
    font-size: 12px;
    color: var(--text-secondary);
  }
</style>
