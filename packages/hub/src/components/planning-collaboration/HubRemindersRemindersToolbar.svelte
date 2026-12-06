<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		summary: '11 in the next 14 days · 2 due now',
		newReminderLabel: 'New reminder'
	};
</script>

<script lang="ts">
	import NewReminderButton from '../shared-primitives/NewReminderButton.svelte';
	import StatusChip from '../shared-primitives/StatusChip.svelte';

	let {
		summary,
		newReminderLabel,
		chip,
		onnew
	}: {
		summary: string;
		newReminderLabel: string;
		chip?: { text: string; tone?: 'default' | 'warning' };
		onnew?: (event: MouseEvent) => void;
	} = $props();
</script>

<hx-section class="reminders-toolbar" data-harness-component="hub-reminders-reminders-toolbar">
	<hx-div class="reminders-lead">
		<hx-span class="reminders-summary">{summary}</hx-span>
		{#if chip}
			<StatusChip text={chip.text} tone={chip.tone} />
		{/if}
	</hx-div>
	<hx-div class="reminders-new">
		<NewReminderButton label={newReminderLabel} onclick={onnew} />
	</hx-div>
</hx-section>

<style>
	.reminders-toolbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		box-sizing: border-box;
		width: 100%;
		margin: 0;
		padding: 0;
		background: transparent;
	}

	.reminders-lead {
		display: flex;
		flex: 0 1 auto;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}

	.reminders-summary {
		flex: 0 1 auto;
		min-width: 0;
		margin: 0;
		color: var(--hx-color-text-muted);
		font-size: 11px;
		font-weight: 400;
		letter-spacing: normal;
		line-height: 1.4;
		white-space: nowrap;
	}

	.reminders-new {
		display: flex;
		flex: none;
		align-items: center;
	}

	@media (max-width: 600px) {
		.reminders-toolbar {
			padding: 16px 16px 18px;
		}

		.reminders-summary {
			font-size: 13px;
			line-height: 1.4;
		}

		.reminders-new :global(.new-reminder-button) {
			width: 124px;
			padding: 0 14px;
		}

		.reminders-new :global(.new-reminder-label) {
			font-size: 14px;
			font-weight: 500;
			line-height: 19.6px;
		}
	}
</style>
