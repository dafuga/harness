<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_s7eakxcass -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
  import type { HubDashboardTile } from './hubPagesShell.types';

  let { scope = "work", tiles = [], computers, quota }: { scope: HubScope; tiles: HubDashboardTile[]; computers?: Snippet; quota?: Snippet } = $props();

  function countFor(label: string): number {
    const tile = tiles.find((item) => item.label === label);
    if (!tile) return 0;
    if (scope === 'both') return tile.work + tile.personal;
    return scope === 'personal' ? tile.personal : tile.work;
  }
</script>

<section class="dashboard hs-dashboard" data-scope={scope} data-part="home-dashboard" aria-label="Home summary">
  <p class="summary">Your work, at a glance.</p>
  <ul class="cards">
    <li class="card inbox">
      <div class="identity"><span class="icon inbox-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4.5h14v15H5z"/><path d="M8 8h8M8 11h8M8 14h5"/></svg></span><div><div class="identity-title">Inbox</div><div class="identity-detail">To review</div></div></div>
      <div class="card-bottom"><div class="metric">Needs you <span class="hs-tile-count">{countFor('Needs you')}</span></div><a class="action primary" href="/?view=needs-you">Open inbox <span aria-hidden="true">→</span></a></div>
    </li>
    <li class="card blocked">
      <div class="identity"><span class="icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8"/><path d="M12 7v10M7 12h10"/></svg></span><div><div class="identity-title">Work</div><div class="identity-detail">Projects</div></div></div>
      <div class="card-bottom"><div class="metric">Blocked <span class="hs-tile-count">{countFor('Blocked')}</span></div><a class="action" href="/?page=tasks" data-sveltekit-reload>View task <span aria-hidden="true">→</span></a></div>
    </li>
    <li class="card progress">
      <div class="identity"><span class="icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/></svg></span><div><div class="identity-title">Work</div><div class="identity-detail">Projects</div></div></div>
      <div class="card-bottom"><div class="metric">In progress <span class="hs-tile-count">{countFor('In progress')}</span></div><a class="action" href="/?page=tasks" data-sveltekit-reload>View tasks <span aria-hidden="true">→</span></a></div>
    </li>
    <li class="card agents">
      <div class="identity"><span class="icon people-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="2.5"/><path d="M4 18v-1a5 5 0 0 1 10 0v1M15 5.8a2.5 2.5 0 0 1 0 4.8M16 13a4 4 0 0 1 4 4v1"/></svg></span><div><div class="identity-title">Work</div><div class="identity-detail">Team</div></div></div>
      <div class="card-bottom"><div class="metric">Agents <span class="hs-tile-count">{countFor('Agents')}</span></div><a class="action" href="/?page=agents" data-sveltekit-reload>View agents <span aria-hidden="true">→</span></a></div>
    </li>
  </ul>
  {#if computers || quota}
    <div class="status">
      {#if computers}<section aria-label="Computers">{@render computers()}</section>{/if}
      {#if computers && quota}<span aria-hidden="true">·</span>{/if}
      {#if quota}<section aria-label="Quota">{@render quota()}</section>{/if}
    </div>
  {/if}
</section>

<style>
  .dashboard { display: block; box-sizing: border-box; background: #f2efe3; color: #0d1b29; font-family: Inter, system-ui, sans-serif; }
  .dashboard :global(*) { box-sizing: border-box; }
  .summary { margin: 0 0 26px; color: #33465a; font-size: 18px; }
  .cards { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 20px; padding: 0; margin: 0; list-style: none; }
  .card { display: flex; flex-direction: column; justify-content: space-between; aspect-ratio: 1 / 1; min-width: 0; padding: 24px; border: 1px solid #ccd5e0; border-radius: 20px; background: #f8fafc; box-shadow: 0 1px 2px #0d1b290d; }
  .inbox { border-color: #edbd35; border-top: 5px solid #f8c32f; padding-top: 20px; background: linear-gradient(180deg, #f9edc4 0%, #f8fafc 55%); }
  .blocked { background: #f0f3f9; }
  .agents { background: #e9ebef; }
  .identity { display: flex; align-items: center; gap: 12px; min-width: 0; }
  .icon { display: grid; flex: 0 0 40px; width: 40px; height: 40px; place-items: center; border: 1px solid #cdd6e1; border-radius: 12px; background: #e2e8f0; color: #34465a; }
  .inbox-icon, .people-icon { background: #f8fafc; }
  .inbox-icon { border-color: #edbd35; color: #0d1b29; }
  .icon svg { width: 22px; height: 22px; }
  .identity-title { font-size: 16px; font-weight: 650; line-height: 1.2; }
  .identity-detail { margin-top: 3px; color: #536276; font-size: 13px; line-height: 1.2; }
  .inbox .identity-detail { color: #745100; }
  .card-bottom { display: flex; flex-direction: column; align-items: flex-start; gap: 20px; }
  .metric { font-size: 24px; font-weight: 750; letter-spacing: -0.04em; line-height: 1.1; }
  .metric :global(.hs-tile-count) { font-weight: inherit; display: inline; margin-left: 3px; color: #765300; font-size: 1.15em; }
  .action { display: inline-flex; align-items: center; justify-content: center; gap: 10px; min-height: 44px; padding: 0 16px; border: 1px solid #aab7c6; border-radius: 999px; background: #f8fafc; color: #0d1b29; font-size: 14px; font-weight: 650; line-height: 1; text-decoration: none; white-space: nowrap; }
  .action.primary { border-color: #f5c12d; background: #f7c333; }
  .action:focus-visible { outline: 3px solid #805b00; outline-offset: 3px; }
  .status { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 26px; color: #536276; font-size: 14px; }
  @media (max-width: 1100px) { .cards { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; } .card { padding: 18px; } .inbox { padding-top: 14px; } .metric { font-size: 20px; } }
  @media (max-width: 600px) { .summary { margin-bottom: 20px; font-size: 14px; } .cards { gap: 12px; } .card { padding: 12px; border-radius: 14px; } .inbox { padding-top: 8px; } .identity { gap: 7px; } .icon { flex-basis: 28px; width: 28px; height: 28px; border-radius: 8px; } .icon svg { width: 16px; height: 16px; } .identity-title { font-size: 12px; } .identity-detail { font-size: 10px; } .metric { font-size: 15px; } .card-bottom { gap: 8px; } .action { min-height: 32px; padding: 0 9px; gap: 5px; font-size: 10px; } .status { margin-top: 16px; font-size: 11px; } }
</style>