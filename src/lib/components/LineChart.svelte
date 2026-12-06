<script lang="ts">
  /** Line chart with a shared y axis, crosshair and tooltip. */
  interface LineSeries {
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
    series: LineSeries[];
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

  let all = $derived(series.flatMap((s) => s.values));
  let lo = $derived(Math.min(0, ...all));
  let ticks = $derived(niceTicks(lo, Math.max(1e-9, ...all)));
  let y0 = $derived(ticks[0]);
  let y1 = $derived(ticks[ticks.length - 1]);
  let step = $derived(iw / Math.max(1, categories.length - 1));
  const x = (i: number) => m.left + i * step;
  const y = (v: number) => m.top + ih - ((v - y0) / (y1 - y0 || 1)) * ih;

  let hover = $state<number | null>(null);

  function niceTicks(min: number, max: number): number[] {
    const raw = (max - min) / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const st = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw) ?? raw;
    const out = [];
    for (let t = Math.floor(min / st) * st; t <= max + st * 0.999; t += st) out.push(Math.round(t / st) * st);
    return out;
  }
  const path = (vals: number[]) => vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  function move(e: PointerEvent) {
    const svg = (e.currentTarget as SVGRectElement).ownerSVGElement!;
    const box = svg.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    hover = Math.max(0, Math.min(categories.length - 1, Math.round((px - m.left) / step)));
  }
  const fmtTick = (t: number) => t.toLocaleString('da-DK', { maximumFractionDigits: 2 });
</script>

<div class="chart">
  <div class="legend">
    {#each series as s (s.label)}<span><i style:background={s.color}></i>{s.label}</span>{/each}
  </div>
  <svg viewBox="0 0 {W} {H}" role="img" aria-label={ariaLabel}>
    {#each ticks as t (t)}
      <line class="grid" class:zero={t === 0 && y0 < 0} x1={m.left} x2={W - m.right} y1={y(t)} y2={y(t)} />
      <text class="axis" x={m.left - 6} y={y(t)} text-anchor="end" dominant-baseline="middle">{fmtTick(t)}</text>
    {/each}
    {#each categories as c, i (i)}
      {#if i % labelEvery === 0}<text class="axis" x={x(i)} y={H - 6} text-anchor="middle">{c}</text>{/if}
    {/each}
    {#if hover !== null}<line class="crosshair" x1={x(hover)} x2={x(hover)} y1={m.top} y2={m.top + ih} />{/if}
    {#each series as s (s.label)}
      <path d={path(s.values)} fill="none" stroke={s.color} stroke-width="2" stroke-linejoin="round" />
      {#if hover !== null}
        <circle cx={x(hover)} cy={y(s.values[hover])} r="4" fill={s.color} stroke="var(--surface-1)" stroke-width="2" />
      {/if}
    {/each}
    <rect
      role="presentation"
      x={m.left - step / 2}
      y={m.top}
      width={iw + step}
      height={ih}
      fill="transparent"
      onpointermove={move}
      onpointerleave={() => (hover = null)}
    />
    <text class="axis" x={4} y={2} dominant-baseline="hanging">{unit}</text>
  </svg>
  {#if hover !== null}
    <div class="tooltip" style:left="{Math.min(85, Math.max(15, (x(hover) / W) * 100))}%">
      <strong>{categories[hover]}</strong>
      {#each series as s (s.label)}
        <span><i style:background={s.color}></i>{s.label} <b>{format(s.values[hover])}</b></span>
      {/each}
    </div>
  {/if}
</div>
