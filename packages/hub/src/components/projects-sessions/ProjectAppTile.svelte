<script lang="ts">
  let { id = "", name = "", platform = "", iconKind = "", available = false, actionLabel = "" }: { id: string; name: string; platform: string; iconKind: string; available: boolean; actionLabel: string } = $props();
</script>

<article class="app-tile" data-part="project-apps-history" data-field="id" data-app-id={id}>
  <div class="app-icon-box" data-field="iconKind" aria-hidden="true">
    {#if iconKind === "desktop" || iconKind === "macos"}
      <svg class="app-icon-svg" viewBox="0 0 20 20" fill="none">
        <rect x="2.5" y="3.5" width="15" height="10.5" rx="1.75" stroke="currentColor" stroke-width="1.5" />
        <path d="M7 16.5H13M10 14V16.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
      </svg>
    {:else if iconKind === "mobile" || iconKind === "ios" || iconKind === "phone"}
      <svg class="app-icon-svg" viewBox="0 0 20 20" fill="none">
        <rect x="5.5" y="2.5" width="9" height="15" rx="2" stroke="currentColor" stroke-width="1.5" />
        <circle cx="10" cy="14.75" r="0.75" fill="currentColor" />
      </svg>
    {:else}
      <svg class="app-icon-svg" viewBox="0 0 20 20" fill="none">
        <rect x="2.5" y="3.5" width="15" height="13" rx="2" stroke="currentColor" stroke-width="1.5" />
        <path d="M2.5 7.5H17.5" stroke="currentColor" stroke-width="1.5" />
      </svg>
    {/if}
  </div>

  <div class="app-tile-body">
    <h2 class="app-name" data-field="name">{name}</h2>
    <p class="app-platform" data-field="platform">{platform}</p>
    {#if available}
      <button
        type="button"
        class="app-open-btn"
        data-action="onOpenApp"
        data-field="actionLabel"
        data-app-id={id}
      >
        {actionLabel}
      </button>
    {/if}
  </div>
</article>

<style>
  .app-tile {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 32px;
    min-height: 196px;
    padding: 18px;
    border-radius: 14px;
    background: #ffffff;
    border: 1px solid #e5e7eb;
    box-sizing: border-box;
  }

  .app-icon-box {
    width: 36px;
    height: 36px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 10px;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    color: #334155;
  }

  .app-icon-svg {
    width: 18px;
    height: 18px;
  }

  .app-tile-body {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
  }

  .app-name {
    margin: 0;
    font-size: 15px;
    line-height: 1.3;
    font-weight: 600;
    color: #111827;
  }

  .app-platform {
    margin: 2px 0 12px;
    font-size: 12px;
    line-height: 1.4;
    color: #6b7280;
  }

  .app-open-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 6px 16px;
    border-radius: 9999px;
    background: #ffffff;
    border: 1px solid #d1d5db;
    color: #111827;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
  }

  .app-open-btn:hover {
    background: #f9fafb;
    border-color: #9ca3af;
  }
</style>
