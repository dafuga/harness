<script lang="ts">
  let { name = "", mark = "", description = "", apps = [], selectedTab = "", historyAvailable = false, canOpenProject = false }: { name: string; mark: string; description: string; apps: { id: string; name: string; platform: string; iconKind: string; available: boolean; actionLabel: string }[]; selectedTab: string; historyAvailable: boolean; canOpenProject: boolean } = $props();

  const activeTab = $derived(selectedTab === "history" || selectedTab === "change-history" ? "history" : "apps");
</script>

<div class="project-detail-page" data-part="project-identity-actions">
  <header class="project-header">
    <div class="back-row">
      <button type="button" class="back-link" data-action="onBack" aria-label="Back to Projects">
        <span aria-hidden="true">←</span>
        <span>Projects</span>
      </button>
    </div>

    <div class="identity-row">
      <div class="mark-box">
        <span data-project-mark data-field="mark" aria-hidden="true">{#if mark === 'checkerboard'}
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M3 3h6v6H3zM15 3h6v6h-6zM9 9h6v6H9zM3 15h6v6H3zM15 15h6v6h-6z"/></svg>
      {:else if mark === 'calendar'}
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="6" width="14" height="14" rx="2"/><path d="M8 3v6M16 3v6M5 10h14M9 14h6M9 17h4"/></svg>
      {:else if mark === 'house'}
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10l9-6 9 6M5 10h14M6 10v9M18 10v9M4 20h16M10 19v-6h4v6"/></svg>
      {:else}
        {name.slice(0, 1).toUpperCase()}
      {/if}</span>
      </div>
      <div class="identity-meta">
        <span class="identity-eyebrow">PROJECT</span>
        <div class="title-line">
          <h1 class="project-name" data-field="name">{name}</h1>
          <span class="count-pill" data-field="apps">{apps.length} {apps.length === 1 ? "app" : "apps"}</span>
        </div>
      </div>
    </div>

    <div class="summary-action-row">
      {#if description}
        <p class="project-description" data-field="description">{description}</p>
      {:else}
        <p class="project-description" data-field="description"></p>
      {/if}

      {#if canOpenProject}
        <button type="button" class="open-project-btn" data-action="onOpenProject" data-field="canOpenProject">
          <span>Open project</span>
          <svg class="external-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M6.5 3.5H3.5C2.94772 3.5 2.5 3.94772 2.5 4.5V12.5C2.5 13.0523 2.94772 13.5 3.5 13.5H11.5C12.0523 13.5 12.5 13.0523 12.5 12.5V9.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
            <path d="M9.5 2.5H13.5V6.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M13.5 2.5L7.5 8.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
          </svg>
        </button>
      {/if}
    </div>
  </header>

  <nav class="tabs-bar" role="tablist" aria-label="Project sections" data-field="selectedTab">
    <button
      type="button"
      role="tab"
      class="tab-btn"
      class:is-active={activeTab === "apps"}
      aria-selected={activeTab === "apps"}
      data-action="onApps"
    >
      <span>Apps</span>
      <span class="tab-count">{apps.length}</span>
    </button>
    <button
      type="button"
      role="tab"
      class="tab-btn"
      class:is-active={activeTab === "history"}
      aria-selected={activeTab === "history"}
      data-action="onHistory"
    >
      <span>Change history</span>
    </button>
  </nav>

  {#if activeTab === "apps"}
    {#if apps.length > 0}
      <section class="apps-grid" aria-label="Applications" data-field="apps">
        {#each apps as app (app.id)}
          <article class="app-tile" data-field="id" data-app-id={app.id}>
            <div class="app-icon-box" data-field="iconKind" aria-hidden="true">
              {#if app.iconKind === "desktop" || app.iconKind === "macos"}
                <svg class="app-icon-svg" viewBox="0 0 20 20" fill="none">
                  <rect x="2.5" y="3.5" width="15" height="10.5" rx="1.75" stroke="currentColor" stroke-width="1.5" />
                  <path d="M7 16.5H13M10 14V16.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
                </svg>
              {:else if app.iconKind === "mobile" || app.iconKind === "ios" || app.iconKind === "phone"}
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
              <h2 class="app-name" data-field="name">{app.name}</h2>
              <p class="app-platform" data-field="platform">{app.platform}</p>
              {#if app.available}
                <button
                  type="button"
                  class="app-open-btn"
                  data-action="onOpenApp"
                  data-field="actionLabel"
                  data-app-id={app.id}
                >
                  {app.actionLabel}
                </button>
              {/if}
            </div>
          </article>
        {/each}
      </section>
    {:else}
      <div class="empty-panel" data-field="apps">
        <p class="empty-text">No apps available for this project.</p>
      </div>
    {/if}
  {:else}
    <section class="history-panel" aria-label="Change history" data-field="historyAvailable">
      {#if !historyAvailable}
        <p class="empty-text">Change history is unavailable for this project.</p>
      {:else}
        <p class="empty-text">No change history recorded.</p>
      {/if}
    </section>
  {/if}
</div>

<style>
  .project-detail-page {
    display: flex;
    flex-direction: column;
    gap: 20px;
    color: #111827;
    background: #f7f4e8;
    padding: 20px 24px 32px;
    box-sizing: border-box;
  }

  .project-header {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .back-row {
    display: flex;
    align-items: center;
  }

  .back-link {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0;
    border: none;
    background: transparent;
    color: #4b5563;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
  }

  .back-link:hover {
    color: #111827;
  }

  .identity-row {
    display: flex;
    align-items: center;
    gap: 14px;
  }

  .mark-box {
    width: 48px;
    height: 48px;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 12px;
    background: #ffffff;
    border: 1px solid #e5e0ce;
    color: #111827;
    font-size: 20px;
    font-weight: 700;
  }

  .identity-meta {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .identity-eyebrow {
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #6b7280;
  }

  .title-line {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
  }

  .project-name {
    margin: 0;
    font-size: 26px;
    line-height: 1.15;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: #111827;
  }

  .count-pill {
    display: inline-flex;
    align-items: center;
    padding: 2px 10px;
    border-radius: 9999px;
    background: #f5e8c7;
    border: 1px solid #e5cf97;
    color: #5c4311;
    font-size: 12px;
    font-weight: 600;
    line-height: 1.4;
  }

  .summary-action-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  .project-description {
    margin: 0;
    font-size: 14px;
    line-height: 1.5;
    color: #4b5563;
  }

  .open-project-btn {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
    padding: 8px 16px;
    border: 1px solid #e0b122;
    border-radius: 9999px;
    background: #f4c430;
    color: #111827;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }

  .open-project-btn:hover {
    background: #eab920;
  }

  .external-icon {
    width: 14px;
    height: 14px;
  }

  .tabs-bar {
    display: flex;
    align-items: center;
    gap: 24px;
    border-bottom: 1px solid #e5e0ce;
  }

  .tab-btn {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 10px 0;
    border: none;
    border-bottom: 2px solid transparent;
    background: transparent;
    color: #6b7280;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
  }

  .tab-btn.is-active {
    color: #111827;
    font-weight: 600;
    border-bottom-color: #7c5e10;
  }

  .tab-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 1px 7px;
    border-radius: 9999px;
    background: #ece8d9;
    color: #374151;
    font-size: 11px;
    font-weight: 600;
  }

  .apps-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
  }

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

  .empty-panel,
  .history-panel {
    padding: 24px;
    border-radius: 14px;
    background: #ffffff;
    border: 1px solid #e5e7eb;
  }

  .empty-text {
    margin: 0;
    font-size: 14px;
    color: #6b7280;
  }

  @media (max-width: 640px) {
    .project-detail-page {
      padding: 16px;
    }

    .summary-action-row {
      flex-direction: column;
      align-items: flex-start;
    }

    .apps-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }

    .app-tile {
      min-height: 164px;
      padding: 14px;
      gap: 20px;
    }
  }
</style>
