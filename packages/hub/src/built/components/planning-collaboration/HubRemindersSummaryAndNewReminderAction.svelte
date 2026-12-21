<!-- @harness-uid u_3x2ko6vyv6 -->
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
		newReminderLabel,
		onNewReminder
	}: {
		summary: string;
		newReminderLabel: string;
		onNewReminder?: (event: MouseEvent) => void;
	} = $props();
</script>

<div class="hub-reminders-summary-and-new-reminder-action">
	<p class="summary">{summary}</p>
	<NewReminderButton label={newReminderLabel} onclick={onNewReminder} />
</div>

<style>
	.hub-reminders-summary-and-new-reminder-action {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-12);
		min-width: 0;
		max-width: 100%;
	}

	.summary {
		flex: 1 1 auto;
		min-width: 0;
		margin: 0;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-sm);
		line-height: var(--hx-style-leading-normal);
		overflow-wrap: anywhere;
	}

	.hub-reminders-summary-and-new-reminder-action :global(button) {
		flex: 0 0 auto;
	}
</style>
