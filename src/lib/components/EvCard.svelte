<script lang="ts">
  import type { EvConfig, GridTariffs } from '../engine';
  import type { EvLoad } from '../engine/ev';
  import { fmtKWh } from '../format';
  import NumberField from './NumberField.svelte';

  let { ev = $bindable(), tariffs = $bindable(), load }: { ev: EvConfig; tariffs: GridTariffs; load: EvLoad } = $props();
</script>

<div class="ev">
  <div class="head">
    <label class="toggle"><input type="checkbox" bind:checked={ev.enabled} /> Electric car</label>
    {#if ev.enabled}<span class="badge">{fmtKWh(load.annualKWh)}/yr</span>{/if}
  </div>
  {#if ev.enabled}
    <div class="grid">
      <NumberField label="Driving" bind:value={ev.annualKm} unit="km/yr" step={1000} min={0} />
      <NumberField label="Consumption" bind:value={ev.kWhPer100Km} unit="kWh/100 km" step={1} min={0} />
      <NumberField label="Charger power" bind:value={ev.chargerKW} unit="kW" step={0.1} min={0} hint="3.7 kW (1-phase 16 A), 11 kW (3-phase 16 A)" />
      <NumberField label="Grid connection" bind:value={tariffs.gridConnectionKW} unit="kW" step={0.1} min={1} hint="3×25 A ≈ 17.3 kW, 3×35 A ≈ 24.2 kW, 3×63 A ≈ 43.6 kW" />
      <NumberField label="Plugged in from" bind:value={ev.arriveHour} unit=":00" step={1} min={0} max={23} />
      <NumberField label="Ready by" bind:value={ev.departHour} unit=":00" step={1} min={0} max={23} />
    </div>
    <label class="check"><input type="checkbox" bind:checked={ev.smartCharging} /> Smart charging in the cheapest hours</label>
    <p class="note">
      Charging power is capped by the charger and by the grid connection minus the house load in each hour.
      {#if load.limitedHours > 0}The grid connection limited charging in {load.limitedHours} hours.{/if}
      {#if load.unmetKWh > 0.5}<strong>{fmtKWh(load.unmetKWh)} could not be charged in time.</strong>{/if}
    </p>
  {/if}
</div>

<style>
  .ev {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: 12px;
    border-top: 1px solid var(--border);
  }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .toggle {
    font-weight: 600;
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 15px;
  }
  .badge {
    font-size: 11px;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--surface-2);
    color: var(--text-secondary);
  }
  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .check {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 13px;
  }
  .note {
    margin: 0;
    font-size: 12px;
    color: var(--text-secondary);
  }
</style>
