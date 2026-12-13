<script lang="ts">
  let { project = "", mark = "", question = "", summary = "" }: { project: string; mark: string; question: string; summary: string } = $props();
</script>

<div class="needs-you-prompt" data-part="question-context">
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

<style>
  .needs-you-prompt {
    background-color: #f2efe3;
    color: #18181b;
    font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    padding: 0;
    margin: 0;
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

  .unavailable-text {
    margin: 0;
    font-size: 14px;
    line-height: 1.5;
    color: #78716c;
  }

  @media (max-width: 640px) {
    .question {
      font-size: 24px;
    }
  }
</style>
