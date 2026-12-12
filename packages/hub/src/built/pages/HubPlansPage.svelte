<script lang="ts">
  let { plans = [], summary = "" }: { plans: { id: string; project: string; status: string; title: string; completedSteps: number; totalSteps: number; iconKind: string; highlighted: boolean; canOpen: boolean; openStepsLabel: string }[]; summary: string } = $props();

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

<main class="ny" data-part="plans-overview">
  <header class="ny-head">
    <div class="ny-title-row">
      <h1 id="ny-title">Plans</h1>
      <span class="hx-pill">{plans.length}</span>
    </div>
    {#if summary}
      <p class="ny-summary">{summary}</p>
    {/if}
  </header>

  {#if plans.length === 0}
    <p class="ny-empty">No plans available.</p>
  {:else}
    <ul class="ny-grid">
      {#each plans as row (row.id)}
        <li class="ny-grid-item">
          <article class="hx-card ny-tile" class:is-highlighted={row.highlighted}>
            <div class="ny-tile-head">
              <div class="ny-icon" class:is-highlighted={row.highlighted} aria-hidden="true">
                {#if row.iconKind === "chart"}
                  <svg viewBox="0 0 20 20" width="18" height="18" fill="none">
                    <path d="M3.5 4.5v11h13" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
                    <path d="M6 12.5l3.2-3.2 2.4 2.1L15.5 7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                {:else if row.iconKind === "list"}
                  <svg viewBox="0 0 20 20" width="18" height="18" fill="none">
                    <rect x="4.5" y="3.5" width="11" height="13" rx="2" stroke="currentColor" stroke-width="1.6" />
                    <path d="M7.5 7.5h5M7.5 10.5h5M7.5 13.5h3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
                  </svg>
                {:else if row.iconKind === "check"}
                  <svg viewBox="0 0 20 20" width="18" height="18" fill="none">
                    <circle cx="10" cy="10" r="6.5" stroke="currentColor" stroke-width="1.6" />
                    <path d="M7.2 10.2l1.9 1.9 3.8-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                {:else if row.iconKind === "palette"}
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
                <span class="ny-project">{row.project}</span>
                <span class="ny-state">{row.status}</span>
              </div>
            </div>

            <div class="ny-progress-block">
              <div class="ny-progress-row">
                {#if row.totalSteps > 0}
                  <span>{row.completedSteps}/{row.totalSteps} steps</span>
                {:else}
                  <span>Progress unavailable</span>
                {/if}
              </div>
              <div class="ny-progress">
                <div
                  class="ny-progress-fill"
                  class:is-complete={row.totalSteps > 0 && row.completedSteps >= row.totalSteps}
                  style="width: {progressPercent(row.completedSteps, row.totalSteps)}%"
                ></div>
              </div>
            </div>

            <div class="ny-spacer"></div>

            <h2 class="ny-tile-title">{row.title}</h2>

            <div class="ny-actions">
              <button
                type="button"
                class="ny-review"
                class:is-primary={row.highlighted}
                data-plan-id={row.id}
                disabled={!row.canOpen}
              >
                <span>{row.openStepsLabel}</span>
                <svg class="ny-arrow" viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
                  <path d="M3 8h9.5M9 4.5L12.5 8 9 11.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </button>
            </div>
          </article>
        </li>
      {/each}
    </ul>
  {/if}
</main>

<style>
  .ny {
    width: 100%;
    padding: 0;
    margin: 0;
    box-sizing: border-box;
    color: #0f172a;
  }

  .ny-head {
    margin-bottom: 20px;
  }

  .ny-title-row {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  #ny-title {
    margin: 0;
    font-size: 1.875rem;
    line-height: 1.15;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: #0f172a;
  }

  .hx-pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 26px;
    height: 26px;
    padding: 0 8px;
    border-radius: 9999px;
    background: #faecc4;
    border: 1px solid #e2c05b;
    color: #5c4308;
    font-size: 0.8125rem;
    font-weight: 600;
    line-height: 1;
    box-sizing: border-box;
  }

  .ny-summary {
    margin: 8px 0 0;
    font-size: 0.9375rem;
    line-height: 1.4;
    color: #475569;
  }

  .ny-empty {
    margin: 24px 0 0;
    font-size: 0.9375rem;
    color: #64748b;
  }

  .ny-grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 16px;
    width: 100%;
  }

  .ny-grid-item {
    min-width: 0;
  }

  .hx-card.ny-tile {
    display: flex;
    flex-direction: column;
    width: 100%;
    aspect-ratio: 1 / 1;
    padding: 18px;
    box-sizing: border-box;
    border-radius: 16px;
    border: 1px solid #dde1e7;
    background: #f5f6f8;
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
  }

  .ny-grid-item:nth-child(4n + 2) .hx-card.ny-tile:not(.is-highlighted) {
    background: #f1f3f7;
    border-color: #dce1e9;
  }

  .ny-grid-item:nth-child(4n + 3) .hx-card.ny-tile:not(.is-highlighted) {
    background: #f8f9fb;
    border-color: #e3e6eb;
  }

  .ny-grid-item:nth-child(4n + 4) .hx-card.ny-tile:not(.is-highlighted) {
    background: #eff1f4;
    border-color: #dadfe6;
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

  @media (max-width: 1024px) {
    .ny-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }
  }

  @media (max-width: 640px) {
    .ny-head {
      margin-bottom: 14px;
    }

    #ny-title {
      font-size: 1.5rem;
    }

    .ny-summary {
      font-size: 0.8125rem;
    }

    .ny-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }

    .hx-card.ny-tile {
      padding: 12px;
      border-radius: 12px;
    }

    .ny-tile-head {
      gap: 8px;
    }

    .ny-icon {
      flex: 0 0 28px;
      width: 28px;
      height: 28px;
      border-radius: 8px;
    }

    .ny-icon svg {
      width: 15px;
      height: 15px;
    }

    .ny-project {
      font-size: 0.8125rem;
    }

    .ny-state {
      font-size: 0.6875rem;
    }

    .ny-progress-block {
      margin-top: 10px;
    }

    .ny-progress-row {
      font-size: 0.6875rem;
      margin-bottom: 4px;
    }

    .ny-progress {
      height: 5px;
    }

    .ny-spacer {
      min-height: 6px;
    }

    .ny-tile-title {
      margin-bottom: 8px;
      font-size: 0.875rem;
    }

    .ny-review {
      padding: 5px 10px;
      font-size: 0.75rem;
      gap: 4px;
    }

    .ny-arrow {
      width: 12px;
      height: 12px;
    }
  }
</style>
