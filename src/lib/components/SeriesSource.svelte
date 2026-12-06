<script lang="ts">
  import { guessValueColumn, parseCsv, seriesToCsv, toHourlySeries, type Aggregation, type HourlySeries } from '../engine';
  import type { UploadedSeries } from '../state.svelte';

  interface Props {
    title: string;
    description: string;
    aggregation: Aggregation;
    upload: UploadedSeries | null;
    /** Current effective series, for "download as CSV" */
    current: HourlySeries;
    csvName: string;
    /** Divide by 1000 when values look like DKK/MWh */
    detectPerMWh?: boolean;
    /** Where the current data comes from when nothing is uploaded */
    sourceLabel?: string;
    children?: import('svelte').Snippet;
  }
  let { title, description, aggregation, upload = $bindable(), current, csvName, detectPerMWh = false, sourceLabel = 'Sample data', children }: Props = $props();

  let error = $state('');

  async function onFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    error = '';
    try {
      const csv = parseCsv(await file.text());
      const col = guessValueColumn(csv);
      if (col < 0) {
        error = 'Could not find a numeric column in the file.';
        return;
      }
      const { series, warnings } = toHourlySeries(csv, col, aggregation);
      warnings.unshift(`Using column “${csv.headers[col]}”.`);
      if (detectPerMWh) {
        const mean = series.reduce((a, b) => a + b, 0) / series.length;
        if (mean > 10) {
          for (let i = 0; i < series.length; i++) series[i] /= 1000;
          warnings.push('Values look like DKK/MWh; converted to DKK/kWh.');
        }
      }
      upload = { fileName: file.name, series, warnings };
    } catch (err) {
      error = `Could not read file: ${(err as Error).message}`;
    }
  }

  function download() {
    const blob = new Blob([seriesToCsv(csvName, current)], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${csvName}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  let total = $derived(current.reduce((a, b) => a + b, 0));
</script>

<div class="source">
  <div class="head">
    <h3>{title}</h3>
    <span class="badge" class:uploaded={!!upload}>{upload ? 'Uploaded' : sourceLabel}</span>
  </div>
  <p class="desc">{description}</p>

  {#if upload}
    <div class="file">
      <span>📄 {upload.fileName}</span>
      <button class="link" onclick={() => (upload = null)}>Use sample data instead</button>
    </div>
    {#if upload.warnings.length}
      <ul class="warnings">
        {#each upload.warnings as w (w)}<li>{w}</li>{/each}
      </ul>
    {/if}
  {/if}

  {@render children?.()}

  <div class="actions">
    <label class="button">
      Upload CSV
      <input type="file" accept=".csv,.txt,text/csv" onchange={onFile} hidden />
    </label>
    <button class="link" onclick={download}>Download current as CSV</button>
    <span class="meta">{aggregation === 'sum' ? `Σ ${Math.round(total).toLocaleString('da-DK')}` : `avg ${(total / current.length).toFixed(3)}`}</span>
  </div>
  {#if error}<p class="error">{error}</p>{/if}
</div>

<style>
  .source {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 0;
    border-top: 1px solid var(--border);
  }
  .source:first-of-type {
    border-top: none;
    padding-top: 0;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  h3 {
    margin: 0;
    font-size: 15px;
  }
  .badge {
    font-size: 11px;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--surface-2);
    color: var(--text-secondary);
  }
  .badge.uploaded {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .desc {
    margin: 0;
    font-size: 13px;
    color: var(--text-secondary);
  }
  .file {
    display: flex;
    gap: 12px;
    align-items: center;
    font-size: 13px;
    flex-wrap: wrap;
  }
  .warnings {
    margin: 0;
    padding-left: 18px;
    font-size: 12px;
    color: var(--text-secondary);
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }
  .meta {
    margin-left: auto;
    font-size: 12px;
    color: var(--text-secondary);
    font-variant-numeric: tabular-nums;
  }
  .error {
    color: var(--critical);
    font-size: 13px;
    margin: 0;
  }
</style>
