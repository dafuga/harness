<script lang="ts">
  let { id = "", project = "", status = "", title = "", completedSteps = 0, totalSteps = 0, iconKind = "", highlighted = false, canOpen = false, openStepsLabel = "" }: { id: string; project: string; status: string; title: string; completedSteps: number; totalSteps: number; iconKind: string; highlighted: boolean; canOpen: boolean; openStepsLabel: string } = $props();

  function progressPercent(completed: number, total: number): number {
    if (total <= 0) {
      return 0;
    }
    const raw = (completed * 100) / total;
    if (raw < 0) {
      return 0;
    }
    if (raw > 100) {
      return 100;
    }
    return raw;
  }
</script>

<article class="hx-card ny-tile" class:is-highlighted={highlighted} data-part="plan-progress-tiles">
  <div class="ny-tile-head">
    <div class="ny-icon" class:is-highlighted={highlighted} aria-hidden="true">
      {#if iconKind === "chart"}
        <svg viewBox="0 0 20 20" width="18" height="18" fill="none">
          <path d="M3.5 4.5v11h13" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
          <path d="M6 12.5l3.2-3.2 2.4 2.1L15.5 7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      {:else if iconKind === "list"}
        <svg viewBox="0 0 20 20" width="18" height="18" fill="none">
          <rect x="4.5" y="3.5" width="11" height="13" rx="2" stroke="currentColor" stroke-width="1.6" />
          <path d="M7.5 7.5h5M7.5 10.5h5M7.5 13.5h3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
        </svg>
      {:else if iconKind === "check"}
        <svg viewBox="0 0 20 20" width="18" height="18" fill="none">
          <circle cx="10" cy="10" r="6.5" stroke="currentColor" stroke-width="1.6" />
          <path d="M7.2 10.2l1.9 1.9 3.8-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      {:else if iconKind === "palette"}
        <svg viewBox="0 0 20 20" width="18" height="18" fill="none">
          <path d="M10 3.5a6.5 6.5 0 1 0 0 13h1.2a1.6 1.6 0 0 0 1.4-2.4c-.4-.7.1-1.6.9-1.6H15a2.5 2.5 0 0 0 1.5-4.5A6.5 6.5 0 0 0 10 3.5Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
          <circle cx="7.2" cy="8.5" r="0.9" fill="currentColor" />
          <circle cx="10" cy="6.8" r="0.9" fill="currentColor" />
          <circle cx="12.8" cy="8.5" r="0.9" fill="currentColor" />
        </svg>
      {:else}
        <svg viewBox="0 0 20 20" width="18" height="18" fill="none">
          <rect x="4.5" y="4.5" width="11" height="11" rx="2" stroke="currentColor" stroke-width="1.6" />
          <path d="M7.5 10l1.8 1.8 3.4-3.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      {/if}
    </div>
    <div class="ny-meta">
      <span class="ny-project">{project}</span>
      <span class="ny-state">{status}</span>
    </div>
  </div>

  <div class="ny-progress-block">
    <div class="ny-progress-row">
      {#if totalSteps > 0}
        <span>{completedSteps}/{totalSteps} steps</span>
      {:else}
        <span>Progress unavailable</span>
      {/if}
    </div>
    <div class="ny-progress">
      <div
        class="ny-progress-fill"
        class:is-complete={totalSteps > 0 && completedSteps >= totalSteps}
        style="width: {progressPercent(completedSteps, totalSteps)}%"
      ></div>
    </div>
  </div>

  <div class="ny-spacer"></div>

  <h2 class="ny-tile-title">{title}</h2>

  <div class="ny-actions">
    <button
      type="button"
      class="ny-review"
      class:is-primary={highlighted}
      data-plan-id={id}
      disabled={!canOpen}
    >
      <span>{openStepsLabel}</span>
      <svg class="ny-arrow" viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
        <path d="M3 8h9.5M9 4.5L12.5 8 9 11.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
  </div>
</article>

<style>
  .hx-card.ny-tile {
    display: flex;
    flex-direction: column;
    width: 100%;
    max-width: 320px;
    aspect-ratio: 1 / 1;
    padding: 18px;
    box-sizing: border-box;
    border-radius: 16px;
    border: 1px solid #dde1e7;
    background: #f5f6f8;
    color: #0f172a;
  }

  .hx-card.ny-tile.is-highlighted {
    background: linear-gradient(180deg, #fdf2d0 0%, #ffffff 58%);
    border: 1.5px solid #e6bc40;
  }

  .ny-tile-head {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .ny-icon {
    flex: 0 0 36px;
    width: 36px;
    height: 36px;
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #e4e8ef;
    color: #334155;
  }

  .ny-icon.is-highlighted {
    background: #ffffff;
    border: 1px solid #ead8a4;
    color: #1e293b;
  }

  .ny-meta {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .ny-project {
    font-size: 0.9375rem;
    font-weight: 600;
    line-height: 1.25;
    color: #0f172a;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .ny-state {
    font-size: 0.8125rem;
    line-height: 1.25;
    color: #475569;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .ny-progress-block {
    margin-top: 16px;
  }

  .ny-progress-row {
    font-size: 0.75rem;
    line-height: 1.2;
    color: #475569;
    margin-bottom: 6px;
  }

  .ny-progress {
    width: 100%;
    height: 6px;
    border-radius: 9999px;
    background: #e2e6ec;
    overflow: hidden;
  }

  .ny-progress-fill {
    height: 100%;
    border-radius: 9999px;
    background: #f5c842;
    transition: width 0.2s ease;
  }

  .ny-progress-fill.is-complete {
    background: #7c5806;
  }

  .ny-spacer {
    flex: 1 1 auto;
    min-height: 10px;
  }

  .ny-tile-title {
    margin: 0 0 12px;
    font-size: 1.0625rem;
    font-weight: 700;
    line-height: 1.25;
    color: #0f172a;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .ny-actions {
    display: flex;
    align-items: center;
    justify-content: flex-start;
  }

  .ny-review {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 7px 14px;
    border-radius: 9999px;
    border: 1px solid #cbd5e1;
    background: #ffffff;
    color: #0f172a;
    font-size: 0.8125rem;
    font-weight: 600;
    line-height: 1.2;
    cursor: pointer;
  }

  .ny-review.is-primary {
    background: #f5c842;
    border-color: #eab308;
    color: #0f172a;
  }

  .ny-review:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .ny-arrow {
    flex: 0 0 auto;
  }
</style>
