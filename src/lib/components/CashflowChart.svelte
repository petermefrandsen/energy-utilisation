<script lang="ts">
  import type { CashflowRow } from '../engine';
  import { fmtDkk } from '../format';

  let { rows }: { rows: CashflowRow[] } = $props();

  const W = 640;
  const H = 240;
  const m = { top: 12, right: 12, bottom: 24, left: 64 };
  const iw = W - m.left - m.right;
  const ih = H - m.top - m.bottom;

  const series = [
    { key: 'cumulative' as const, label: 'Cumulative cash flow', color: 'var(--series-1)' },
    { key: 'discountedCumulative' as const, label: 'Discounted (NPV basis)', color: 'var(--series-2)' },
  ];

  let lo = $derived(Math.min(0, ...rows.flatMap((r) => [r.cumulative, r.discountedCumulative])));
  let hi = $derived(Math.max(0, ...rows.flatMap((r) => [r.cumulative, r.discountedCumulative])));
  let ticks = $derived(niceTicks(lo, hi));
  let yMin = $derived(ticks[0]);
  let yMax = $derived(ticks[ticks.length - 1]);
  let n = $derived(Math.max(1, rows.length - 1));
  const x = (i: number) => m.left + (i / n) * iw;
  const y = (v: number) => m.top + ih - ((v - yMin) / (yMax - yMin || 1)) * ih;

  let hover = $state<number | null>(null);

  function niceTicks(a: number, b: number): number[] {
    const span = Math.max(1, b - a);
    const raw = span / 5;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw) ?? raw;
    const start = Math.floor(a / step) * step;
    const out = [];
    for (let t = start; t <= b + step * 0.999; t += step) out.push(t);
    return out;
  }

  const path = (key: 'cumulative' | 'discountedCumulative') =>
    rows.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(r[key]).toFixed(1)}`).join('');

  function onMove(e: PointerEvent) {
    const svg = e.currentTarget as SVGSVGElement;
    const rect = svg.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const i = Math.round(((px - m.left) / iw) * n);
    hover = i >= 0 && i <= n ? i : null;
  }
  const fmtK = (v: number) => `${Math.round(v / 1000).toLocaleString('da-DK')}k`;
</script>

<div class="chart">
  <div class="legend">
    {#each series as s (s.key)}
      <span><i style:background={s.color}></i>{s.label}</span>
    {/each}
  </div>
  <svg
    viewBox="0 0 {W} {H}"
    role="img"
    aria-label="Cumulative cash flow by year in DKK"
    onpointermove={onMove}
    onpointerleave={() => (hover = null)}
  >
    {#each ticks as t (t)}
      <line class="grid" class:zero={t === 0} x1={m.left} x2={W - m.right} y1={y(t)} y2={y(t)} />
      <text class="axis" x={m.left - 6} y={y(t)} text-anchor="end" dominant-baseline="middle">{fmtK(t)}</text>
    {/each}
    {#each rows as r, i (r.year)}
      {#if r.year % 5 === 0}
        <text class="axis" x={x(i)} y={H - 6} text-anchor="middle">{r.year === 0 ? 'Year 0' : r.year}</text>
      {/if}
    {/each}
    {#if hover !== null}
      <line class="crosshair" x1={x(hover)} x2={x(hover)} y1={m.top} y2={m.top + ih} />
    {/if}
    {#each series as s (s.key)}
      <path d={path(s.key)} fill="none" stroke={s.color} stroke-width="2" stroke-linejoin="round" />
      {#if hover !== null}
        <circle cx={x(hover)} cy={y(rows[hover][s.key])} r="4.5" fill={s.color} stroke="var(--surface-1)" stroke-width="2" />
      {/if}
    {/each}
    <text class="axis" x={4} y={m.top} dominant-baseline="hanging">DKK</text>
  </svg>
  {#if hover !== null}
    {@const r = rows[hover]}
    <div class="tooltip" style:left="{(x(hover) / W) * 100}%">
      <strong>Year {r.year}</strong>
      <span><i style:background={series[0].color}></i>Cumulative <b>{fmtDkk(r.cumulative)}</b></span>
      <span><i style:background={series[1].color}></i>Discounted <b>{fmtDkk(r.discountedCumulative)}</b></span>
      {#if r.year > 0}
        <span>Savings <b>{fmtDkk(r.savings)}</b></span>
        <span>Costs <b>{fmtDkk(r.costs)}</b></span>
      {:else}
        <span>Investment <b>{fmtDkk(r.costs)}</b></span>
      {/if}
    </div>
  {/if}
</div>

