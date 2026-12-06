<script lang="ts">
  import type { Result } from '../engine';
  import { fmtDkk, fmtPct, fmtYears } from '../format';

  let { r }: { r: Result } = $props();
</script>

<div class="kpis">
  <div class="tile hero">
    <span class="k">Net present value</span>
    <span class="v" class:neg={r.npv < 0}>{fmtDkk(r.npv)}</span>
    <span class="s">{r.npv >= 0 ? 'Investment pays off at the chosen discount rate' : 'Does not pay off at the chosen discount rate'}</span>
  </div>
  <div class="tile">
    <span class="k">Simple payback</span>
    <span class="v">{fmtYears(r.simplePaybackYears)}</span>
    <span class="s">Discounted: {fmtYears(r.discountedPaybackYears)}</span>
  </div>
  <div class="tile">
    <span class="k">IRR</span>
    <span class="v">{r.irr === null ? '–' : fmtPct(r.irr)}</span>
    <span class="s">Internal rate of return</span>
  </div>
  <div class="tile">
    <span class="k">Investment</span>
    <span class="v">{fmtDkk(r.capex)}</span>
    <span class="s">incl. VAT and installation</span>
  </div>
  <div class="tile">
    <span class="k">Savings, year 1</span>
    <span class="v">{fmtDkk(r.yearOneSavings)}</span>
    <span class="s">{fmtDkk(r.baselineYearCost)} → {fmtDkk(r.scenarioYearCost)}</span>
  </div>
  <div class="tile">
    <span class="k">Self-consumption</span>
    <span class="v">{fmtPct(r.selfConsumptionRatio)}</span>
    <span class="s">Self-sufficiency {fmtPct(r.selfSufficiencyRatio)}</span>
  </div>
</div>

<style>
  .kpis {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
  }
  .tile {
    background: var(--surface-1);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .hero {
    grid-column: 1 / -1;
  }
  .k {
    font-size: 12px;
    color: var(--text-secondary);
  }
  .v {
    font-size: 22px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .hero .v {
    font-size: 32px;
  }
  .v.neg {
    color: var(--critical);
  }
  .s {
    font-size: 12px;
    color: var(--text-secondary);
  }
  @media (max-width: 640px) {
    .kpis {
      grid-template-columns: repeat(2, 1fr);
    }
  }
</style>
