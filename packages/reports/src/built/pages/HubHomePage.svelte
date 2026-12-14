<script lang="ts">
import type { HubHomePageProps } from './HubHomePage.types';
import PageHeading from '../components/PageHeading.svelte';
import StatusCard from '../components/StatusCard.svelte';
let { overview = {}, quota = [], computers = [] }: HubHomePageProps = $props();
</script>
<main data-part="HubHomePage">
  <div class="page-shell">
    <div class="heading-wrap"><PageHeading title="Home" subtitle="Your work, at a glance" countLabel="" /></div>
    <ul class="status-grid" data-field="overview">
      <li class="status-card"><StatusCard title="Needs you" /><p class="status-card-count"><a href="/tasks?column=needs-you" aria-label="Open questions in Tasks">{overview.needsYouCount}</a></p><p class="status-card-action"><a id="pg-open-inbox" href="/tasks?column=needs-you">Open inbox</a></p></li>
      <li class="status-card"><StatusCard title="Blocked" /><p class="status-card-count">{overview.blockedTasksCount}</p><p class="status-card-action"><a id="pg-view-blocked" href="/tasks?status=blocked">View blocked</a></p></li>
      <li class="status-card"><StatusCard title="In progress" /><p class="status-card-count">{overview.activeTasksCount}</p><p class="status-card-action"><a id="pg-view-tasks" href="/tasks">View tasks</a></p></li>
      <li class="status-card"><StatusCard title="Agents" /><p class="status-card-count">{overview.activeAgentsCount}</p><p class="status-card-action"><a id="pg-view-agents" href="/agents">View agents</a></p></li>
    </ul>
    {#if quota && computers}
    {#if quota.length === 0 && computers.length === 0}<p class="empty-status">Nothing yet. There is nothing here yet.</p>{/if}
    {#if computers.length > 0 || quota.length > 0}<p class="quiet-status">{#if computers.length > 0}<span data-status="computers" data-field="computers">{computers.length} linked computers{#each computers as row (row.hostId)}{" · "}{row.name}{/each}</span>{/if}{#if computers.length > 0 && quota.length > 0}{" · "}{/if}{#if quota.length > 0}<span data-status="quota" data-field="quota">{#each quota as row (row.id)}{row.provider}: {#each row.limits as limit}{limit.remainingPercent}% left{/each}{/each}</span>{/if}</p>{/if}
    {/if}
  </div>
</main>
<style>
main{margin:0;padding:0;color:var(--hx-color-text);font-family:var(--hx-font-family-body)}
.page-shell{margin:0}
.heading-wrap{margin:0 0 28px;padding:0 0 28px}
.status-grid{list-style:none;margin:28px 0 0;padding:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}
.status-card{background:var(--hx-color-surface-card);border:1px solid var(--hx-color-border);border-radius:12px;padding:20px 22px 18px;display:flex;flex-direction:column;justify-content:space-between;min-height:156px;box-shadow:0 1px 2px rgba(26,31,38,0.04);min-width:0}
.status-card:hover{border-color:var(--hx-color-border-strong);box-shadow:0 4px 12px rgba(26,31,38,0.06)}
.status-card-count{margin:12px 0 18px;font-size:38px;line-height:1;font-weight:600;letter-spacing:-0.03em;font-variant-numeric:tabular-nums;color:var(--hx-color-text);overflow-wrap:anywhere}
.status-card-action{margin:0;padding-top:12px;border-top:1px solid var(--hx-color-border)}
.status-card-action a{display:inline-flex;align-items:center;gap:6px;min-height:44px;font-size:13.5px;line-height:1.3;font-weight:600;color:var(--hx-color-primary-ink);text-decoration:none}
.status-card-action a::after{content:"\2192";color:var(--hx-color-primary-ink);font-weight:600}
.status-card-action a:hover{text-decoration:underline;text-underline-offset:3px}
.status-card-action a:focus-visible{outline:2px solid var(--hx-color-primary-ink);outline-offset:3px;border-radius:4px}
.quiet-status{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:22px 0 0;font-size:13px;line-height:1.5;color:var(--hx-color-text-muted)}
.empty-status{margin:22px 0 0;font-size:14px;line-height:1.5;color:var(--hx-color-text-muted)}
@media (max-width:1023px){.status-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:639px){.status-grid{grid-template-columns:1fr;gap:12px}.status-card{min-height:0;padding:18px 18px 10px;width:100%}.status-card-count{font-size:34px;margin:10px 0 14px}.status-card-action a{display:flex;width:100%;justify-content:space-between}}
</style>