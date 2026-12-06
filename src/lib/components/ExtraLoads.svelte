<script lang="ts">
  import type { ExtraLoad, ExtraLoadProfile } from '../engine';

  let { loads = $bindable() }: { loads: ExtraLoad[] } = $props();

  const profiles: { value: ExtraLoadProfile; label: string }[] = [
    { value: 'night', label: 'Night (22–06), e.g. EV' },
    { value: 'heating', label: 'Heating season, e.g. heat pump' },
    { value: 'daytime', label: 'Daytime (09–16)' },
    { value: 'evening', label: 'Evening (16–22)' },
    { value: 'flat', label: 'Flat, all hours' },
  ];

  const presets: Omit<ExtraLoad, 'id'>[] = [
    { name: 'Electric car (15,000 km/yr)', annualKWh: 2700, profile: 'night' },
    { name: 'Heat pump', annualKWh: 4500, profile: 'heating' },
  ];

  function add(p: Omit<ExtraLoad, 'id'> = { name: 'Extra load', annualKWh: 1000, profile: 'flat' }) {
    loads = [...loads, { ...p, id: crypto.randomUUID() }];
  }
  function remove(id: string) {
    loads = loads.filter((l) => l.id !== id);
  }
</script>

<div class="extra">
  <h3>Additional consumption estimates</h3>
  <p class="desc">Add expected new loads on top of the consumption data, such as an EV or heat pump.</p>
  {#each loads as l (l.id)}
    <div class="row">
      <input class="name" bind:value={l.name} aria-label="Name" />
      <input class="kwh" type="number" step="100" min="0" bind:value={l.annualKWh} aria-label="kWh per year" />
      <span class="unit">kWh/yr</span>
      <select bind:value={l.profile} aria-label="Usage profile">
        {#each profiles as p (p.value)}<option value={p.value}>{p.label}</option>{/each}
      </select>
      <button class="link" onclick={() => remove(l.id)} aria-label="Remove">✕</button>
    </div>
  {/each}
  <div class="actions">
    {#each presets as p (p.name)}
      <button class="chip" onclick={() => add(p)}>+ {p.name}</button>
    {/each}
    <button class="chip" onclick={() => add()}>+ Custom</button>
  </div>
</div>

<style>
  .extra {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: 12px;
    border-top: 1px solid var(--border);
  }
  h3 {
    margin: 0;
    font-size: 15px;
  }
  .desc {
    margin: 0;
    font-size: 13px;
    color: var(--text-secondary);
  }
  .row {
    display: grid;
    grid-template-columns: 1fr 80px auto 1fr auto;
    gap: 6px;
    align-items: center;
  }
  input,
  select {
    padding: 5px 6px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--surface-1);
    color: var(--text-primary);
    font: inherit;
    font-size: 13px;
    min-width: 0;
  }
  .unit {
    font-size: 12px;
    color: var(--text-secondary);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  @media (max-width: 520px) {
    .row {
      grid-template-columns: 1fr 70px auto;
    }
    .row select {
      grid-column: 1 / 3;
    }
  }
</style>
