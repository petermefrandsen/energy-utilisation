<script lang="ts">
  import { evAnnualKm, type EvConfig, type EvSummary, type GridTariffs } from '../engine';
  import { fmtKWh } from '../format';
  import NumberField from './NumberField.svelte';

  let { ev = $bindable(), tariffs = $bindable(), load }: { ev: EvConfig; tariffs: GridTariffs; load: EvSummary | null } = $props();
</script>

<div class="ev">
  <div class="head">
    <label class="toggle"><input type="checkbox" bind:checked={ev.enabled} /> Electric cars</label>
    {#if ev.enabled && load}<span class="badge">{fmtKWh(load.annualKWh)}/yr</span>{/if}
  </div>
  {#if ev.enabled}
    <div class="grid">
      {#if ev.cars?.length}
        {#each ev.cars as car, k (k)}
          <label class="select"><span>Name</span><input bind:value={car.name} /></label>
          <NumberField label="Driving" bind:value={car.annualKm} unit="km/yr" step={1000} min={0} />
        {/each}
        <span class="sum">All cars: {evAnnualKm(ev).toLocaleString('da-DK')} km/yr</span>
        <span class="actions">
          <button class="link" onclick={() => ev.cars!.push({ name: `Car ${ev.cars!.length + 1}`, annualKm: 15000 })}>Add car</button>
          {#if ev.cars.length > 1}<button class="link" onclick={() => ev.cars!.pop()}>Remove last</button>{/if}
        </span>
      {:else}
        <NumberField label="Driving, all cars" bind:value={ev.annualKm} unit="km/yr" step={1000} min={0} />
      {/if}
      <NumberField label="Consumption" bind:value={ev.kWhPer100Km} unit="kWh/100 km" step={1} min={0} />
      <NumberField label="Charger power" bind:value={ev.chargerKW} unit="kW" step={0.1} min={0} hint="3.7 kW (1-phase 16 A), 11 kW (3-phase 16 A)" />
      <NumberField label="Grid connection" bind:value={tariffs.gridConnectionKW} unit="kW" step={0.1} min={1} hint="3×25 A ≈ 17.3 kW, 3×35 A ≈ 24.2 kW. Your main fuse is in Eloverblik master data." />
      <NumberField label="Charging efficiency" bind:value={ev.chargingEfficiency} unit="%" step={1} factor={100} />
      <span></span>
      <NumberField label="Plugged in from" bind:value={ev.arriveHour} unit=":00" step={1} min={0} max={23} hint="Same hour as 'Ready by' means the car is always plugged in" />
      <NumberField label="Ready by" bind:value={ev.departHour} unit=":00" step={1} min={0} max={23} />
    </div>
    <label class="check"><input type="checkbox" bind:checked={ev.seasonal} /> More energy per km in winter (about +20 % Dec–Feb)</label>
    <label class="check"><input type="checkbox" bind:checked={ev.homeWeekends} /> Plugged in all day on weekends</label>
    <label class="check"><input type="checkbox" bind:checked={ev.smartCharging} /> Smart charging in the cheapest hours</label>
    {#if ev.smartCharging}
      <label class="check"><input type="checkbox" bind:checked={ev.solarAware} /> Prefer solar surplus (solar-optimised charging)</label>
    {/if}
    <p class="note">
      Charging power is capped by the charger and by the grid connection minus the house load in each hour.
      {#if load && load.fromSolarKWh > 0}{fmtKWh(load.fromSolarKWh)} of charging comes straight from solar surplus.{/if}
      {#if load && load.limitedHours > 0}The grid connection limited charging in {load.limitedHours} hours.{/if}
      {#if load && load.unmetKWh > 0.5}<strong>{fmtKWh(load.unmetKWh)} could not be charged in time.</strong>{/if}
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
  .select {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 13px;
  }
  .select span {
    color: var(--text-secondary);
  }
  .select input {
    padding: 6px 8px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--surface-1);
    color: var(--text-primary);
    font: inherit;
  }
  .sum {
    font-size: 13px;
    align-self: center;
  }
  .actions {
    display: flex;
    gap: 12px;
    align-self: center;
  }
</style>
