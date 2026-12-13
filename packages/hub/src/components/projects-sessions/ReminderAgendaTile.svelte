<script lang="ts">
  let { dueLabel = "", sourceLabel = "", title = "", openLabel = "", highlighted = false }: { dueLabel: string; sourceLabel: string; title: string; openLabel: string; highlighted: boolean } = $props();
</script>

<article class="reminder-tile" class:highlighted data-part="reminders-heading">
  <div class="tile-meta">
    <span class="tile-icon" aria-hidden="true">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
        <rect x="2.5" y="3.5" width="11" height="10" rx="2" stroke="currentColor" stroke-width="1.4" />
        <path d="M2.5 6.5h11M5.5 2v2.5M10.5 2v2.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
      </svg>
    </span>
    <div class="tile-time-source">
      <span class="tile-due" data-field="dueLabel">{dueLabel}</span>
      <span class="tile-source" data-field="sourceLabel">{sourceLabel}</span>
    </div>
  </div>

  <h2 class="tile-title" data-field="title">{title}</h2>

  <div class="tile-footer">
    <button type="button" class="tile-open-btn" data-action="onOpen" data-field="openLabel">{openLabel}<span class="arrow" aria-hidden="true">→</span></button>
  </div>
</article>

<style>
  .reminder-tile {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 1.5rem;
    padding: 1rem;
    border-radius: 1rem;
    border: 1px solid var(--border-subtle, #e2e8f0);
    background: var(--surface-card, #f4f5f7);
    min-height: 11.5rem;
    box-sizing: border-box;
  }

  .reminder-tile.highlighted {
    border: 1.5px solid var(--accent-gold-border, #e6b83a);
    background: linear-gradient(180deg, rgba(245, 197, 66, 0.24) 0%, #ffffff 62%);
  }

  .tile-meta {
    display: flex;
    align-items: flex-start;
    gap: 0.625rem;
  }

  .tile-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2rem;
    height: 2rem;
    border-radius: 0.5rem;
    background: var(--surface-icon, #e5e7eb);
    color: var(--text-secondary, #475569);
    flex-shrink: 0;
  }

  .reminder-tile.highlighted .tile-icon {
    background: #ffffff;
    border: 1px solid rgba(230, 184, 58, 0.45);
    color: var(--text-primary, #111827);
  }

  .tile-time-source {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
  }

  .tile-due {
    font-size: 0.875rem;
    font-weight: 600;
    line-height: 1.25;
    color: var(--text-primary, #111827);
  }

  .tile-source {
    font-size: 0.75rem;
    line-height: 1.25;
    color: var(--text-secondary, #64748b);
  }

  .reminder-tile.highlighted .tile-source {
    color: #854d0e;
  }

  .tile-title {
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
    line-height: 1.35;
    color: var(--text-primary, #111827);
  }

  .tile-footer {
    display: flex;
    align-items: center;
  }

  .tile-open-btn {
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

  .arrow {
    font-size: 0.8125rem;
    line-height: 1;
  }
</style>
