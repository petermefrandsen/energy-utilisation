<script lang="ts">
  import { MONTH_LABELS, type Scenario } from '../engine';
  import { fmtInt } from '../format';

  let { rows }: { rows: Scenario[] } = $props();

  const saving = (sc: Scenario | undefined, m: number) => (sc ? sc.r.monthly[m].baselineCost - sc.r.monthly[m].scenarioCost : 0);
  let by = $derived(Object.fromEntries(rows.map((r) => [r.label, r])));
  let cols = $derived([
    { label: 'Solar only', f: (m: number) => saving(by['Solar only'], m) },
    { label: 'Battery only', f: (m: number) => saving(by['Battery only'], m) },
    { label: 'Battery trading', f: (m: number) => saving(by['Battery trading'], m) },
    { label: 'Battery on top of solar', f: (m: number) => saving(by['Solar + battery'], m) - saving(by['Solar only'], m) },
    { label: 'Trading battery on top of solar', f: (m: number) => saving(by['Solar + battery trading'], m) - saving(by['Solar only'], m) },
  ]);
</script>

<div class="scroll">
  <table>
    <thead>
      <tr><th>Month</th>{#each cols as c (c.label)}<th>{c.label}</th>{/each}</tr>
    </thead>
    <tbody>
      {#each MONTH_LABELS as name, m (name)}
        <tr><th>{name}</th>{#each cols as c (c.label)}<td>{fmtInt(c.f(m))} kr.</td>{/each}</tr>
      {/each}
      <tr class="total">
        <th>Year</th>
        {#each cols as c (c.label)}<td>{fmtInt(MONTH_LABELS.reduce((a, _, m) => a + c.f(m), 0))} kr.</td>{/each}
      </tr>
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
    padding: 5px 8px;
    text-align: right;
    border-bottom: 1px solid var(--border);
  }
  th:first-child {
    text-align: left;
  }
  thead th {
    color: var(--text-secondary);
    font-weight: 500;
    vertical-align: bottom;
  }
  .total th,
  .total td {
    font-weight: 600;
  }
</style>
