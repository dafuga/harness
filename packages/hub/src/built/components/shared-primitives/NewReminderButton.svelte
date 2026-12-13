<script lang="ts">
  let { label = "", onclick }: { label: string; onclick?: (event: MouseEvent) => void } = $props();
</script>

<button type="button" class="new-reminder-button" data-part="NewReminderButton" data-action="onNewReminder">
  <span data-field="label">{label || "New reminder"}</span>
  <span class="plus-icon" aria-hidden="true">+</span>
</button>

<style>
  .new-reminder-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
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

  .plus-icon {
    font-size: 1rem;
    line-height: 1;
  }

  @media (max-width: 639px) {
    .new-reminder-button {
      width: 100%;
    }
  }
</style>
