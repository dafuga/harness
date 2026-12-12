<script lang="ts">
  let { project = "", mark = "", title = "", status = "", id = "", agent = "", started = "", currentWork = "", latestNote = "", chatAvailable = false }: { project: string; mark: string; title: string; status: string; id: string; agent: string; started: string; currentWork: string; latestNote: string; chatAvailable: boolean } = $props();

  const agentInitial = $derived(agent.trim() ? agent.trim().charAt(0).toUpperCase() : "?");
</script>

<div class="task-detail-page">
  <div class="task-heading-block" data-part="task-heading">
    <button type="button" class="back-btn" data-back data-action="onBack" aria-label="Back to Tasks">
      <svg class="back-arrow" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12.5 8H3.5" />
        <path d="M7.5 4L3.5 8L7.5 12" />
      </svg>
      <span>Tasks</span>
    </button>

    <div class="heading-row">
      <div class="heading-identity">
        <div class="project-mark-badge">
          <svg class="checkerboard-mark" viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
            <rect x="0" y="0" width="5" height="5" fill="#17191c" />
            <rect x="13" y="0" width="5" height="5" fill="#17191c" />
            <rect x="6.5" y="6.5" width="5" height="5" fill="#17191c" />
            <rect x="0" y="13" width="5" height="5" fill="#17191c" />
            <rect x="13" y="13" width="5" height="5" fill="#17191c" />
          </svg>
          <span class="project-mark-slot" data-project-mark data-field="mark" aria-hidden="true">{#if mark === 'checkerboard'}
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M3 3h6v6H3zM15 3h6v6h-6zM9 9h6v6H9zM3 15h6v6H3zM15 15h6v6h-6z"/></svg>
      {:else if mark === 'calendar'}
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="6" width="14" height="14" rx="2"/><path d="M8 3v6M16 3v6M5 10h14M9 14h6M9 17h4"/></svg>
      {:else if mark === 'house'}
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10l9-6 9 6M5 10h14M6 10v9M18 10v9M4 20h16M10 19v-6h4v6"/></svg>
      {:else}
        {project.slice(0, 1).toUpperCase()}
      {/if}</span>
        </div>

        <div class="heading-text">
          {#if project}
            <div class="project-name" data-field="project">{project}</div>
          {:else}
            <div class="project-name project-name--muted" data-field="project">Project unavailable</div>
          {/if}

          {#if title}
            <h1 class="task-title" data-field="title">{title}</h1>
          {:else}
            <h1 class="task-title task-title--muted" data-field="title">Task unavailable</h1>
          {/if}
        </div>
      </div>

      {#if status}
        <span class="status-pill" data-field="status">
          <span class="status-dot" aria-hidden="true"></span>
          <span>{status}</span>
        </span>
      {:else}
        <span class="status-pill status-pill--unavailable" data-field="status">
          <span class="status-dot status-dot--unavailable" aria-hidden="true"></span>
          <span>Unavailable</span>
        </span>
      {/if}
    </div>
  </div>

  <section class="status-card" aria-label="Task status">
    <div class="status-meta-row">
      <div class="agent-block">
        <span class="agent-avatar" aria-hidden="true">{agentInitial}</span>
        <div class="meta-text">
          <span class="meta-label">AGENT</span>
          {#if agent}
            <span class="meta-value" data-field="agent">{agent}</span>
          {:else}
            <span class="meta-value meta-value--muted" data-field="agent">Unavailable</span>
          {/if}
        </div>
      </div>

      {#if started}
        <div class="started-block">
          <span class="meta-label">STARTED</span>
          <span class="meta-value" data-field="started">{started}</span>
        </div>
      {/if}
    </div>

    <div class="current-work-block">
      <div class="meta-label">CURRENT WORK</div>
      {#if currentWork}
        <p class="current-work-value" data-field="currentWork">{currentWork}</p>
      {:else}
        <p class="current-work-value current-work-value--muted" data-field="currentWork">Current work unavailable</p>
      {/if}
    </div>

    {#if latestNote}
      <div class="latest-note-block">
        <span class="note-icon-badge" aria-hidden="true">
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4.5 2.5h7a1 1 0 0 1 1 1v10l-4.5-2.5L3.5 13.5v-10a1 1 0 0 1 1-1z" />
          </svg>
        </span>
        <p class="latest-note-text" data-field="latestNote">{latestNote}</p>
      </div>
    {/if}

    <div class="status-action-row">
      <button
        type="button"
        class="open-chat-btn"
        data-task-id={id}
        data-action="onOpenChat"
        disabled={!chatAvailable}
      >
        <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M2.5 3.5h11a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H6.5l-3 2.5v-2.5h-1a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1z" />
          <path d="M5.5 7.5h5" />
        </svg>
        <span>Open chat</span>
      </button>
    </div>
  </section>
</div>

<style>
  .task-detail-page {
    display: flex;
    flex-direction: column;
    gap: 18px;
    color: #17191c;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    background: transparent;
  }

  .task-heading-block {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 18px;
    width: 100%;
  }

  .back-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0;
    border: none;
    background: transparent;
    color: #4f565e;
    font-size: 13px;
    font-weight: 500;
    line-height: 1.2;
    cursor: pointer;
  }

  .back-btn:hover {
    color: #17191c;
  }

  .heading-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    width: 100%;
  }

  .heading-identity {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
    flex: 1 1 auto;
  }

  .project-mark-badge {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    flex-shrink: 0;
    border-radius: 10px;
    background: #fcfbf7;
    border: 1px solid #e6dec2;
  }

  .project-mark-badge:has(.project-mark-slot > *) .checkerboard-mark {
    display: none;
  }

  .project-mark-slot {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 0;
    line-height: 0;
  }

  .heading-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .project-name {
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #5f666e;
    line-height: 1.2;
  }

  .project-name--muted {
    color: #8a9096;
  }

  .task-title {
    margin: 0;
    font-size: 26px;
    font-weight: 700;
    line-height: 1.18;
    color: #17191c;
    word-break: break-word;
  }

  .task-title--muted {
    color: #6b727a;
  }

  .status-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 12px;
    border-radius: 9999px;
    background: #eef7f1;
    border: 1px solid #2b7a53;
    color: #1f5f3f;
    font-size: 12px;
    font-weight: 600;
    line-height: 1.2;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .status-pill--unavailable {
    background: #f0eee6;
    border-color: #c8c3b4;
    color: #5f666e;
  }

  .status-dot {
    width: 6px;
    height: 6px;
    border-radius: 9999px;
    background: #2b7a53;
    flex-shrink: 0;
  }

  .status-dot--unavailable {
    background: #8a9096;
  }

  .status-card {
    width: 100%;
    max-width: 760px;
    box-sizing: border-box;
    background: #fcfbf7;
    border: 1px solid #e6e1d3;
    border-radius: 14px;
    padding: 20px;
    display: flex;
    flex-direction: column;
  }

  .status-meta-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding-bottom: 16px;
    border-bottom: 1px solid #ece8dc;
  }

  .agent-block {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }

  .agent-avatar {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border-radius: 9999px;
    background: #e9eff6;
    color: #26313d;
    font-size: 13px;
    font-weight: 700;
    flex-shrink: 0;
  }

  .meta-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .started-block {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 2px;
    flex-shrink: 0;
    text-align: right;
  }

  .meta-label {
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #6b727a;
    line-height: 1.2;
  }

  .meta-value {
    font-size: 14px;
    font-weight: 600;
    color: #17191c;
    line-height: 1.3;
  }

  .meta-value--muted {
    color: #6b727a;
    font-weight: 500;
  }

  .current-work-block {
    padding: 16px 0;
    border-bottom: 1px solid #ece8dc;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .current-work-value {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
    line-height: 1.35;
    color: #17191c;
  }

  .current-work-value--muted {
    color: #6b727a;
    font-weight: 500;
  }

  .latest-note-block {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding-top: 16px;
  }

  .note-icon-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border-radius: 7px;
    background: #e9eff6;
    color: #36506b;
    flex-shrink: 0;
  }

  .latest-note-text {
    margin: 0;
    font-size: 13px;
    line-height: 1.45;
    color: #4f565e;
    padding-top: 4px;
  }

  .status-action-row {
    margin-top: 18px;
  }

  .open-chat-btn {
    width: 100%;
    height: 44px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    border: none;
    border-radius: 9999px;
    background: #f5c83c;
    color: #17191c;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 150ms ease;
  }

  .open-chat-btn:hover:not(:disabled) {
    background: #ecc030;
  }

  .open-chat-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  @media (max-width: 640px) {
    .heading-row {
      align-items: flex-start;
      gap: 12px;
    }

    .heading-identity {
      align-items: flex-start;
    }

    .task-title {
      font-size: 21px;
      line-height: 1.2;
    }

    .status-card {
      padding: 16px;
    }
  }
</style>
