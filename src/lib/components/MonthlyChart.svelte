<script lang="ts">
  import { MONTH_LABELS, type MonthlyRow } from '../engine';
  import { fmtKWh } from '../format';

  let { rows }: { rows: MonthlyRow[] } = $props();

  const W = 640;
  const H = 240;
  const m = { top: 12, right: 8, bottom: 24, left: 48 };
  const iw = W - m.left - m.right;
  const ih = H - m.top - m.bottom;

  const series = [
    { key: 'consumption' as const, label: 'Consumption', color: 'var(--series-1)' },
    { key: 'pvProduction' as const, label: 'Solar production', color: 'var(--series-2)' },
  ];

  let max = $derived(Math.max(1, ...rows.flatMap((r) => [r.consumption, r.pvProduction])));
  let ticks = $derived(niceTicks(max));
  let top = $derived(ticks[ticks.length - 1]);
  const band = iw / 12;
  const barW = Math.min(18, (band - 10) / 2);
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

  /** Bar path with 4px rounded top, square bottom on the baseline */
  function bar(x: number, w: number, v: number): string {
    const y0 = m.top + ih;
    const y1 = y(v);
    const r = Math.min(4, w / 2, Math.max(0, y0 - y1));
    return `M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 + r}V${y0}Z`;
  }
</script>

<div class="chart">
  <div class="legend">
    {#each series as s (s.key)}
      <span><i style:background={s.color}></i>{s.label}</span>
    {/each}
  </div>
  <svg viewBox="0 0 {W} {H}" role="img" aria-label="Monthly consumption and solar production in kWh">
    {#each ticks as t (t)}
      <line class="grid" x1={m.left} x2={W - m.right} y1={y(t)} y2={y(t)} />
      <text class="axis" x={m.left - 6} y={y(t)} text-anchor="end" dominant-baseline="middle">{t.toLocaleString('da-DK')}</text>
    {/each}
    {#each rows as r, i (r.month)}
      {@const x0 = m.left + i * band + (band - (barW * 2 + 2)) / 2}
      {#if hover === i}<rect class="hl" x={m.left + i * band} y={m.top} width={band} height={ih} />{/if}
      <path d={bar(x0, barW, r.consumption)} fill={series[0].color} />
      <path d={bar(x0 + barW + 2, barW, r.pvProduction)} fill={series[1].color} />
      <text class="axis" x={m.left + i * band + band / 2} y={H - 6} text-anchor="middle">{MONTH_LABELS[r.month]}</text>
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
    <text class="axis" x={4} y={m.top} dominant-baseline="hanging">kWh</text>
  </svg>
  {#if hover !== null}
    {@const r = rows[hover]}
    <div class="tooltip" style:left="{((m.left + hover * band + band / 2) / W) * 100}%">
      <strong>{MONTH_LABELS[r.month]}</strong>
      <span><i style:background={series[0].color}></i>Consumption <b>{fmtKWh(r.consumption)}</b></span>
      <span><i style:background={series[1].color}></i>Solar <b>{fmtKWh(r.pvProduction)}</b></span>
      <span>Grid import <b>{fmtKWh(r.gridImport)}</b></span>
      <span>Export <b>{fmtKWh(r.gridExport)}</b></span>
    </div>
  {/if}
</div>

