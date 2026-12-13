<script lang="ts">
  import type {
    HubRemindersChip,
    HubRemindersRow,
    HubRemindersGroup,
  } from "./HubRemindersPage.types";

  let { pageTitle, desktopChips = [], phoneChips = [], summary = "", newReminderLabel, doneLabel, snoozeLabel, work = { heading: "", count: "", rows: [] }, personal = { heading: "", count: "", rows: [] }, helperText = "", onNewReminder }: { pageTitle?: string; desktopChips: HubRemindersChip[]; phoneChips: HubRemindersChip[]; summary: string; newReminderLabel?: string; doneLabel?: string; snoozeLabel?: string; work: HubRemindersGroup; personal: HubRemindersGroup; helperText: string; onNewReminder?: (event: MouseEvent) => void } = $props();
</script>

<section class="reminders-page" data-part="today-reminder-agenda">
  <header class="reminders-header">
    <div class="heading-group">
      <h1 class="page-title" data-field="pageTitle">{pageTitle || "Reminders"}</h1>
      {#if summary}
        <p class="page-summary" data-field="summary">{summary}</p>
      {/if}
      {#if desktopChips.length > 0}
        <div class="chips-row desktop-chips" data-field="desktopChips">
          {#each desktopChips as chip}
            <span class="chip-badge">
              <span class="chip-leading" data-leading={chip.leading} aria-hidden="true"></span>
              <span>{chip.label}</span>
            </span>
          {/each}
        </div>
      {/if}
      {#if phoneChips.length > 0}
        <div class="chips-row phone-chips" data-field="phoneChips">
          {#each phoneChips as chip}
            <span class="chip-badge">
              <span class="chip-leading" data-leading={chip.leading} aria-hidden="true"></span>
              <span>{chip.label}</span>
            </span>
          {/each}
        </div>
      {/if}
    </div>

    <div class="header-actions">
      <button type="button" class="new-reminder-btn" data-action="onNewReminder" data-field="newReminderLabel">
        <span>{newReminderLabel || "New reminder"}</span>
        <span aria-hidden="true">+</span>
      </button>
    </div>
  </header>

  {#if helperText}
    <p class="helper-text" data-field="helperText">{helperText}</p>
  {/if}

  <div class="groups-stack">
    {#each [work, personal] as group, groupIndex}
      <div class="agenda-group" data-field={groupIndex === 0 ? "work" : "personal"}>
        {#if group.heading || group.count}
          <div class="group-header">
            {#if group.heading}
              <h2 class="group-heading">{group.heading}</h2>
            {/if}
            {#if group.count}
              <span class="group-count">{group.count}</span>
            {/if}
          </div>
        {/if}

        {#if group.rows.length > 0}
          <div class="agenda-grid">
            {#each group.rows as row, rowIndex}
              <article class="agenda-card" class:highlighted={groupIndex === 0 && rowIndex === 0}>
                <div class="card-top">
                  <span class="card-icon" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                      <rect x="2.5" y="3.5" width="11" height="10" rx="2" stroke="currentColor" stroke-width="1.4" />
                      <path d="M2.5 6.5h11M5.5 2v2.5M10.5 2v2.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
                    </svg>
                  </span>
                  <div class="card-meta">
                    <span class="card-due">{row.dueLabel}</span>
                    {#if row.sourceLabel}
                      <span class="card-source">{row.sourceLabel}</span>
                    {/if}
                  </div>
                </div>

                <h3 class="card-title">{row.title}</h3>

                <div class="card-actions">
                  <button type="button" class="card-open-btn" data-action="onOpen">Open</button>
                </div>
              </article>
            {/each}
          </div>
        {:else if group.emptyText}
          <p class="empty-state">{group.emptyText}</p>
        {/if}
      </div>
    {/each}
  </div>
</section>

<style>
  .reminders-page {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
    width: 100%;
    box-sizing: border-box;
  }

  .reminders-header {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 1rem;
  }

  .heading-group {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .page-title {
    margin: 0;
    font-size: 1.625rem;
    font-weight: 700;
    line-height: 1.2;
    letter-spacing: -0.02em;
    color: var(--text-primary, #111827);
  }

  .page-summary {
    margin: 0;
    font-size: 0.875rem;
    line-height: 1.4;
    color: var(--text-secondary, #4b5563);
  }

  .chips-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }

  .desktop-chips {
    display: none;
  }

  .phone-chips {
    display: flex;
  }

  .chip-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    padding: 0.25rem 0.625rem;
    border-radius: 9999px;
    border: 1px solid var(--border-subtle, #e2e8f0);
    background: #ffffff;
    font-size: 0.75rem;
    color: var(--text-secondary, #475569);
  }

  .header-actions {
    display: flex;
    align-items: center;
  }

  .new-reminder-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    width: 100%;
    padding: 0.625rem 1.125rem;
    border: none;
    border-radius: 9999px;
    background: var(--accent-gold, #f5c542);
    color: var(--text-primary, #111827);
    font-size: 0.875rem;
    font-weight: 600;
    line-height: 1.25;
    cursor: pointer;
  }

  .helper-text {
    margin: 0;
    font-size: 0.8125rem;
    color: var(--text-secondary, #64748b);
  }

  .groups-stack {
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
  }

  .agenda-group {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .group-header {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
  }

  .group-heading {
    margin: 0;
    font-size: 0.875rem;
    font-weight: 600;
    color: var(--text-primary, #111827);
  }

  .group-count {
    font-size: 0.75rem;
    color: var(--text-secondary, #64748b);
  }

  .agenda-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
  }

  .agenda-card {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 1.25rem;
    padding: 0.875rem;
    border-radius: 1rem;
    border: 1px solid var(--border-subtle, #e2e8f0);
    background: var(--surface-card, #f4f5f7);
    min-height: 10.5rem;
    box-sizing: border-box;
  }

  .agenda-card.highlighted {
    border: 1.5px solid var(--accent-gold-border, #e6b83a);
    background: linear-gradient(180deg, rgba(245, 197, 66, 0.24) 0%, #ffffff 62%);
  }

  .card-top {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
  }

  .card-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.875rem;
    height: 1.875rem;
    border-radius: 0.5rem;
    background: var(--surface-icon, #e5e7eb);
    color: var(--text-secondary, #475569);
    flex-shrink: 0;
  }

  .agenda-card.highlighted .card-icon {
    background: #ffffff;
    border: 1px solid rgba(230, 184, 58, 0.45);
    color: var(--text-primary, #111827);
  }

  .card-meta {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
  }

  .card-due {
    font-size: 0.875rem;
    font-weight: 600;
    line-height: 1.25;
    color: var(--text-primary, #111827);
  }

  .card-source {
    font-size: 0.75rem;
    line-height: 1.25;
    color: var(--text-secondary, #64748b);
  }

  .agenda-card.highlighted .card-source {
    color: #854d0e;
  }

  .card-title {
    margin: 0;
    font-size: 0.9375rem;
    font-weight: 600;
    line-height: 1.35;
    color: var(--text-primary, #111827);
  }

  .card-actions {
    display: flex;
    align-items: center;
  }

  .card-open-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    padding: 0.375rem 0.875rem;
    border-radius: 9999px;
    border: 1px solid var(--border-control, #cbd5e1);
    background: #ffffff;
    color: var(--text-primary, #111827);
    font-size: 0.8125rem;
    font-weight: 500;
    line-height: 1.25;
    cursor: pointer;
  }

  .card-open-btn::after {
    content: "→";
    font-size: 0.8125rem;
  }

  .empty-state {
    margin: 0;
    padding: 1rem;
    border-radius: 0.75rem;
    border: 1px dashed var(--border-subtle, #cbd5e1);
    font-size: 0.875rem;
    color: var(--text-secondary, #64748b);
  }

  @media (min-width: 640px) {
    .reminders-header {
      flex-direction: row;
      align-items: flex-end;
      justify-content: space-between;
    }

    .page-title {
      font-size: 1.875rem;
    }

    .desktop-chips {
      display: flex;
    }

    .phone-chips {
      display: none;
    }

    .new-reminder-btn {
      width: auto;
    }

    .agenda-grid {
      gap: 1rem;
    }

    .agenda-card {
      padding: 1rem;
      min-height: 11.5rem;
    }

    .card-title {
      font-size: 1rem;
    }
  }

  @media (min-width: 1024px) {
    .agenda-grid {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }
</style>
