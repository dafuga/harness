<script lang="ts">
  let { choices = [] }: { choices: { id: string; title: string; description: string; recommended: boolean; other: boolean; available: boolean }[] } = $props();
</script>

<div class="answer-choices" data-part="answer-choices">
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
  .answer-choices {
    font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    padding: 0;
    margin: 0;
  }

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
    .choices-grid {
      grid-template-columns: 1fr;
      gap: 12px;
    }

    .choice-card {
      min-height: 0;
    }
  }
</style>
