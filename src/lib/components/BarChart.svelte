<script lang="ts">
  /**
   * Bar chart with one or more stacked series per category. Rounded top on the stack only,
   * 2px surface gap between stacked segments, hover tooltip per category.
   */
  interface BarSeries {
    label: string;
    color: string;
    values: number[];
  }

  let {
    categories,
    series,
    unit,
    format,
    labelEvery = 1,
    ariaLabel,
  }: {
    categories: string[];
    series: BarSeries[];
    unit: string;
    format: (v: number) => string;
    labelEvery?: number;
    ariaLabel: string;
  } = $props();

  const W = 640;
  const H = 220;
  const m = { top: 20, right: 8, bottom: 22, left: 48 };
  const iw = W - m.left - m.right;
  const ih = H - m.top - m.bottom;

  let totals = $derived(categories.map((_, i) => series.reduce((a, s) => a + Math.max(0, s.values[i] ?? 0), 0)));
  let ticks = $derived(niceTicks(Math.max(1e-9, ...totals)));
  let top = $derived(ticks[ticks.length - 1] || 1);
  let band = $derived(iw / Math.max(1, categories.length));
  let barW = $derived(Math.max(2, Math.min(28, band * 0.7)));
  const y = (v: number) => m.top + ih - (v / top) * ih;

  let hover = $state<number | null>(null);

  function niceTicks(v: number): number[] {
    const raw = v / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw) ?? raw;
    const out = [];
    for (let t = 0; t <= v + step * 0.999; t += step) out.push(t);
    return out;
  }

  /** Segment path; the top segment gets a 4px rounded top */
  function seg(x: number, w: number, from: number, to: number, roundTop: boolean): string {
    const y0 = y(from);
    let y1 = y(to);
    if (from > 0) {
      // 2px surface gap below each stacked segment
      const gap = Math.min(2, (y0 - y1) / 2);
      return rect(x, w, y0 - gap, y1, roundTop);
    }
    return rect(x, w, y0, y1, roundTop);
  }
  function rect(x: number, w: number, y0: number, y1: number, roundTop: boolean): string {
    const r = roundTop ? Math.min(4, w / 2, Math.max(0, y0 - y1)) : 0;
    return `M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 + r}V${y0}Z`;
  }
  const fmtTick = (t: number) => (top < 2 ? t.toLocaleString('da-DK', { maximumFractionDigits: 2 }) : t.toLocaleString('da-DK'));
</script>

<div class="chart">
  {#if series.length > 1}
    <div class="legend">
      {#each series as s (s.label)}<span><i style:background={s.color}></i>{s.label}</span>{/each}
    </div>
  {/if}
  <svg viewBox="0 0 {W} {H}" role="img" aria-label={ariaLabel}>
    {#each ticks as t (t)}
      <line class="grid" x1={m.left} x2={W - m.right} y1={y(t)} y2={y(t)} />
      <text class="axis" x={m.left - 6} y={y(t)} text-anchor="end" dominant-baseline="middle">{fmtTick(t)}</text>
    {/each}
    {#each categories as c, i (i)}
      {@const x0 = m.left + i * band + (band - barW) / 2}
      {@const last = series.reduce((k, s, j) => ((s.values[i] ?? 0) > 0 ? j : k), -1)}
      {#if hover === i}<rect class="hl" x={m.left + i * band} y={m.top} width={band} height={ih} />{/if}
      {#each series as s, j (s.label)}
        {@const from = series.slice(0, j).reduce((a, p) => a + Math.max(0, p.values[i] ?? 0), 0)}
        {@const v = Math.max(0, s.values[i] ?? 0)}
        {#if v > 0}<path d={seg(x0, barW, from, from + v, j === last)} fill={s.color} />{/if}
      {/each}
      {#if i % labelEvery === 0}
        <text class="axis" x={m.left + i * band + band / 2} y={H - 6} text-anchor="middle">{c}</text>
      {/if}
      <rect
        role="presentation"
        x={m.left + i * band}
        y={m.top}
        width={band}
        height={ih}
        fill="transparent"
        onpointerenter={() => (hover = i)}
        onpointerleave={() => (hover = null)}
      />
    {/each}
    <text class="axis" x={4} y={2} dominant-baseline="hanging">{unit}</text>
  </svg>
  {#if hover !== null}
    <div class="tooltip" style:left="{Math.min(85, Math.max(15, ((m.left + hover * band + band / 2) / W) * 100))}%">
      <strong>{categories[hover]}</strong>
      {#each series as s (s.label)}
        <span><i style:background={s.color}></i>{s.label} <b>{format(s.values[hover] ?? 0)}</b></span>
      {/each}
      {#if series.length > 1}<span>Total <b>{format(totals[hover])}</b></span>{/if}
    </div>
  {/if}
</div>
