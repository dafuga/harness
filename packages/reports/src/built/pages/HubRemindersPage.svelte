<script lang="ts">
import type { HubRemindersPageProps } from './HubRemindersPage.types';
import PageHeading from '../components/PageHeading.svelte';
import ReminderCard from '../components/ReminderCard.svelte';
let { liveReminders = [], linked = false }: HubRemindersPageProps = $props();
</script>

<main data-part="HubRemindersPage">
  <PageHeading title="Reminders" subtitle="" countLabel="" />
  {#if liveReminders.length > 0}
    <section class="card" aria-label="Reminders" data-field="liveReminders">
      {#each liveReminders as row (row.id)}
        <ReminderCard reminder={row} />
      {/each}
    </section>
  {:else}
    <p class="empty">No reminders yet</p>
  {/if}
  {#if linked}<p class="scope-note">Personal reminders aren't shown here yet.</p>{/if}
</main>

<style>
  main { box-sizing: border-box; max-width: 100%; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 24px; background: var(--hx-color-background); color: var(--hx-color-text); font-family: var(--hx-font-family-body); }
  main * { box-sizing: border-box; }
  .card { background: var(--hx-color-surface-card); border: 1px solid var(--hx-color-surface-card-line); border-radius: var(--hx-radius-large); overflow: hidden; max-width: 960px; width: 100%; margin: 0; }
  .scope-note { color: var(--hx-color-text-muted); }
  .empty { margin: 0; padding: var(--hx-space-18) var(--hx-space-20); color: var(--hx-color-text-supporting); font-size: 16px; line-height: 1.4; background: var(--hx-color-surface-card); border: 1px solid var(--hx-color-surface-card-line); border-radius: var(--hx-radius-large); max-width: 960px; font-family: var(--hx-font-family-body); }
  @media (max-width: 900px) { .card, .empty { max-width: 100%; } }
  @media (max-width: 560px) { .card, .empty { max-width: 100%; } }
</style>
