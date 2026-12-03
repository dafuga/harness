<script module lang="ts">
	export const example = {
		summary: '11 in the next 14 days · 2 due now',
		newReminderLabel: 'New reminder'
	};
</script>

<script lang="ts">
	import NewReminderButton from '../shared-primitives/NewReminderButton.svelte';

	let {
		summary,
		newReminderLabel
	}: {
		summary: string;
		newReminderLabel: string;
	} = $props();
</script>

<div class="hub-reminders-summary-and-new-reminder-action">
	<p class="summary">{summary}</p>
	<NewReminderButton label={newReminderLabel} />
</div>

<style>
	.hub-reminders-summary-and-new-reminder-action {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-12);
		padding: var(--hx-space-8) 0;
		min-width: 0;
		max-width: 100%;
	}

	.summary {
		margin: 0;
		min-width: 0;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-sm);
		line-height: 1.4;
		overflow-wrap: anywhere;
	}

	@media (max-width: 600px) {
		.hub-reminders-summary-and-new-reminder-action {
			gap: var(--hx-space-8);
		}
	}
</style>
