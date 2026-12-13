<script lang="ts">
  let { project = "", mark = "", question = "", summary = "", choices = [] }: { project: string; mark: string; question: string; summary: string; choices: { id: string; title: string; description: string; recommended: boolean; other: boolean; available: boolean }[] } = $props();
</script>

<div class="answer-page" data-part="answer-page">
  <div class="prompt-block">
    <button type="button" class="back-btn" data-back>
      <svg class="back-arrow" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <path d="M10.5 3.5 6 8l4.5 4.5M6.5 8h7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <span>Needs you</span>
    </button>

    {#if project}
      <div class="project-row" data-mark-present={mark ? "true" : undefined}>
        <span class="project-mark" aria-hidden="true">
          <svg viewBox="0 0 18 18" width="18" height="18">
            <rect x="1" y="1" width="4.5" height="4.5" rx="0.6" fill="#18181b" />
            <rect x="12.5" y="1" width="4.5" height="4.5" rx="0.6" fill="#18181b" />
            <rect x="6.75" y="6.75" width="4.5" height="4.5" rx="0.6" fill="#18181b" />
            <rect x="1" y="12.5" width="4.5" height="4.5" rx="0.6" fill="#18181b" />
            <rect x="12.5" y="12.5" width="4.5" height="4.5" rx="0.6" fill="#18181b" />
          </svg>
        </span>
        <span class="project-name">{project}</span>
      </div>
    {:else}
      <p class="unavailable-text">Project unavailable</p>
    {/if}

    {#if question}
      <h2 class="question">{question}</h2>
      {#if summary}
        <p class="summary">{summary}</p>
      {/if}
    {:else}
      <p class="unavailable-text">This question is currently unavailable.</p>
    {/if}
  </div>

  {#if choices.length === 0}
    <p class="empty-choices">No choices available.</p>
  {:else}
    <div class="choices-grid">
      {#each choices as row (row.id)}
        <button
          type="button"
          class="choice-card"
          class:recommended={row.recommended}
          class:unavailable={!row.available}
          data-choice-id={row.id}
          data-other={row.other ? "true" : undefined}
          disabled={!row.available}
        >
          <div class="choice-header">
            <span class="choice-title">{row.title}</span>
            {#if row.recommended}
              <span class="recommended-badge">Recommended</span>
            {/if}
          </div>
          {#if row.description}
            <span class="choice-description">{row.description}</span>
          {/if}
          {#if !row.available}
            <span class="choice-unavailable">Unavailable</span>
          {/if}
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .answer-page {
    background-color: #f2efe3;
    color: #18181b;
    font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    padding: 0;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 24px;
  }

  .prompt-block {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 14px;
  }

  .back-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    background: transparent;
    border: 0;
    padding: 4px 0;
    margin: 0 0 6px;
    color: #52525b;
    font-family: inherit;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
  }

  .back-btn:hover {
    color: #18181b;
  }

  .back-btn:focus-visible {
    outline: 2px solid #18181b;
    outline-offset: 2px;
    border-radius: 4px;
  }

  .back-arrow {
    flex-shrink: 0;
  }

  .project-row {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .project-mark {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    border-radius: 7px;
    background-color: #ffffff;
    border: 1px solid #e4dfd0;
    flex-shrink: 0;
  }

  .project-name {
    font-size: 14px;
    font-weight: 600;
    color: #18181b;
    overflow-wrap: anywhere;
  }

  .question {
    margin: 0;
    font-size: 28px;
    line-height: 1.2;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: #18181b;
    overflow-wrap: anywhere;
  }

  .summary {
    margin: 0;
    font-size: 14px;
    line-height: 1.5;
    color: #57534e;
    overflow-wrap: anywhere;
  }

  .unavailable-text,
  .empty-choices {
    margin: 0;
    font-size: 14px;
    line-height: 1.5;
    color: #78716c;
  }

  .choices-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
    align-items: stretch;
  }

  .choice-card {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: flex-start;
    gap: 8px;
    width: 100%;
    min-height: 112px;
    padding: 18px 20px;
    border-radius: 14px;
    border: 1px solid #e5e0d0;
    background-color: #ffffff;
    color: #18181b;
    font-family: inherit;
    text-align: left;
    cursor: pointer;
    transition: border-color 140ms ease, box-shadow 140ms ease;
  }

  .choice-card:hover:not(:disabled) {
    border-color: #c7bfa8;
    box-shadow: 0 2px 8px rgba(24, 24, 27, 0.05);
  }

  .choice-card:focus-visible {
    outline: 2px solid #18181b;
    outline-offset: 2px;
  }

  .choice-card.recommended {
    border-color: #eab336;
    border-top: 3px solid #eab336;
    background: linear-gradient(180deg, #fbf0cf 0%, #ffffff 68%);
  }

  .choice-card.unavailable,
  .choice-card:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .choice-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    width: 100%;
  }

  .choice-title {
    font-size: 16px;
    font-weight: 700;
    line-height: 1.3;
    color: #18181b;
    overflow-wrap: anywhere;
  }

  .recommended-badge {
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    border-radius: 999px;
    background-color: #f4dc96;
    color: #5c430d;
    font-size: 11px;
    font-weight: 600;
    line-height: 1.4;
    white-space: nowrap;
  }

  .choice-description {
    font-size: 13px;
    line-height: 1.45;
    color: #57534e;
    overflow-wrap: anywhere;
  }

  .choice-unavailable {
    font-size: 12px;
    font-weight: 500;
    color: #78716c;
    margin-top: auto;
  }

  @media (max-width: 640px) {
    .question {
      font-size: 24px;
    }

    .choices-grid {
      grid-template-columns: 1fr;
      gap: 12px;
    }

    .choice-card {
      min-height: 0;
    }
  }
</style>
