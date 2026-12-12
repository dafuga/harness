<script lang="ts">
  let { id = "", agent = "", started = "", currentWork = "", latestNote = "", chatAvailable = false }: { id: string; agent: string; started: string; currentWork: string; latestNote: string; chatAvailable: boolean } = $props();

  const agentInitial = $derived(agent.trim() ? agent.trim().charAt(0).toUpperCase() : "?");
</script>

<section class="status-card" data-part="task-status" aria-label="Task status">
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

<style>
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
    color: #17191c;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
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
    .status-card {
      padding: 16px;
    }
  }
</style>
