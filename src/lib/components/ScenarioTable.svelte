<script lang="ts">
  import type { Scenario } from '../engine';
  import { fmtDkk, fmtPct, fmtYears } from '../format';

  let { rows, showDescription = false }: { rows: Scenario[]; showDescription?: boolean } = $props();
</script>

{#if rows.length === 0}
  <p class="loading">Calculating…</p>
{:else}
  <div class="scroll">
    <table>
      <thead>
        <tr><th></th><th>Investment</th><th>Savings yr 1</th><th>NPV</th><th>Payback</th><th>IRR</th></tr>
      </thead>
      <tbody>
        {#each rows as sc (sc.label)}
          <tr>
            <th>
              {sc.label}
              {#if showDescription}<small>{sc.description}</small>{/if}
            </th>
            <td>{fmtDkk(sc.r.capex)}</td>
            <td>{fmtDkk(sc.r.yearOneSavings)}</td>
            <td class:neg={sc.r.npv < 0}>{fmtDkk(sc.r.npv)}</td>
            <td>{fmtYears(sc.r.simplePaybackYears)}</td>
            <td>{sc.r.irr === null ? '–' : fmtPct(sc.r.irr)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}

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
  tbody th {
    text-align: left;
    white-space: normal;
    min-width: 180px;
  }
  thead th {
    color: var(--text-secondary);
    font-weight: 500;
  }
  small {
    display: block;
    font-weight: 400;
    color: var(--text-secondary);
    font-size: 11px;
  }
  td.neg {
    color: var(--critical);
  }
  .loading {
    color: var(--text-secondary);
    font-size: 13px;
  }
</style>
