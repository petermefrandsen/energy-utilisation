<script lang="ts">
  interface Props {
    label: string;
    value: number;
    unit?: string;
    step?: number;
    min?: number;
    max?: number;
    /** Show the value multiplied by this factor (e.g. 100 for percentages) */
    factor?: number;
    hint?: string;
  }
  let { label, value = $bindable(), unit = '', step = 1, min, max, factor = 1, hint }: Props = $props();

  let shown = $derived(Math.round(value * factor * 1e6) / 1e6);

  function onInput(e: Event) {
    const v = (e.currentTarget as HTMLInputElement).valueAsNumber;
    if (Number.isFinite(v)) value = v / factor;
  }
</script>

<label class="field" title={hint}>
  <span class="label">{label}</span>
  <span class="input">
    <input type="number" value={shown} {step} {min} {max} oninput={onInput} />
    {#if unit}<span class="unit">{unit}</span>{/if}
  </span>
</label>

<style>
  .field {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 13px;
  }
  .label {
    color: var(--text-secondary);
  }
  .input {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  input {
    width: 100%;
    min-width: 0;
    padding: 6px 8px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--surface-1);
    color: var(--text-primary);
    font: inherit;
    font-variant-numeric: tabular-nums;
  }
  input:focus {
    outline: 2px solid var(--accent);
    outline-offset: -1px;
  }
  .unit {
    color: var(--text-secondary);
    white-space: nowrap;
    font-size: 12px;
  }
</style>
