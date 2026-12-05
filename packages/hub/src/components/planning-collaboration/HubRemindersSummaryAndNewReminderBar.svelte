<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_wyu7xnaquv -->
<script module lang="ts">
	export const example = {
		summary: '11 in the next 14 days · 2 due now',
		newReminderLabel: 'New reminder'
	};
</script>

<script lang="ts">
	import NewReminderButton from '../shared-primitives/NewReminderButton.svelte';

	let { summary, newReminderLabel }: { summary: string; newReminderLabel: string } = $props();
</script>

<hx-section data-harness-component="hub-reminders-summary-and-new-reminder-bar">
	<hx-div class="bar">
		<hx-span class="summary">{summary}</hx-span>
		<NewReminderButton label={newReminderLabel} />
	</hx-div>
</hx-section>

<style>
	.bar {
		box-sizing: border-box;
		width: 100%;
		height: 42px;
		margin: 0;
		padding: 0;
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.summary {
		min-width: 0;
		font-size: 12px;
		line-height: 18px;
		color: var(--hx-color-text-muted);
		white-space: nowrap;
	}

	.bar :global(.new-reminder-button) {
		flex-shrink: 0;
		border-color: var(--hx-color-border-strong);
	}

	@media (max-width: 600px) {
		.bar {
			height: 44px;
			margin: 0;
			padding: 0 17px 0 16px;
		}

		.summary {
			font-size: 13px;
			line-height: 16px;
		}

		.bar :global(.new-reminder-button) {
			width: 122px;
			height: 44px;
			font-size: 14px;
			line-height: 18px;
		}
	}
</style>
