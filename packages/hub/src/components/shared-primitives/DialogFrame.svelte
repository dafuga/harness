<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_qluzdorfdk -->
<script module lang="ts">
	export const example = {
		title: 'Scheduled tasks',
		summary: '6 upcoming · 5 routines',
		scheduleLabel: 'Schedule',
		closeLabel: 'Close'
	};
	export const examples = {
		HubNewReminderDialog: { title: '', variant: 'hubNewReminderDialog' }
	};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import PageHeader from './PageHeader.svelte';
	import ScheduleButton from './ScheduleButton.svelte';
	import CloseIconButton from './CloseIconButton.svelte';

	let {
		title,
		subtitle,
		actions,
		summary,
		scheduleLabel,
		closeLabel,
		variant,
		children
	}: {
		title: string;
		subtitle?: string;
		actions?: Snippet;
		summary?: string;
		scheduleLabel?: string;
		closeLabel?: string;
		variant?: 'hubNewReminderDialog';
		children?: Snippet;
	} = $props();

	// The New reminder dialog's title is page content, so the frame draws a header only when given one.
	const hasHeader = $derived(
		!variant || Boolean(title || subtitle || summary || actions || scheduleLabel || closeLabel)
	);
</script>

{#snippet scheduledActions()}
	{#if scheduleLabel}<ScheduleButton label={scheduleLabel} />{/if}
	{#if closeLabel}<CloseIconButton label={closeLabel} />{/if}
{/snippet}

<hx-section class="dialog-frame" data-harness-component="dialog-frame" data-variant={variant}>
	{#if hasHeader}
		<PageHeader
			{title}
			subtitle={subtitle ?? summary}
			actions={actions ?? (scheduleLabel || closeLabel ? scheduledActions : undefined)}
		/>
	{/if}
	<hx-div class="dialog-frame-body">
		{@render children?.()}
	</hx-div>
</hx-section>

<style>
	.dialog-frame {
		box-sizing: border-box;
		position: relative;
		display: flex;
		flex-direction: column;
		width: 520px;
		max-width: 100%;
		height: 960px;
		margin: 0;
		padding: 0;
		border-left: 1px solid var(--hx-color-surface-card-line);
		border-radius: 0;
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		overflow: hidden;
	}

	.dialog-frame-body {
		box-sizing: border-box;
		display: block;
		flex: 1 1 0;
		min-height: 0;
		min-width: 0;
		overflow: auto;
	}

	.dialog-frame[data-variant='hubNewReminderDialog'] {
		width: 480px;
		height: 410px;
		padding: var(--hx-space-28) var(--hx-space-28) var(--hx-space-24);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-large);
	}

	/* The design's body sits 12px inside the frame edge, so it reaches back over the padding. */
	.dialog-frame[data-variant='hubNewReminderDialog'] .dialog-frame-body {
		margin: calc(var(--hx-space-12) - 1px - var(--hx-space-28))
			calc(var(--hx-space-12) - 1px - var(--hx-space-28))
			calc(var(--hx-space-12) - 1px - var(--hx-space-24));
		background: var(--hx-color-option);
	}

	@media (max-width: 600px) {
		.dialog-frame {
			width: 100%;
			height: auto;
			min-height: 100vh;
			border-left: 0;
		}

		.dialog-frame-body {
			flex: 1 1 auto;
		}

		.dialog-frame[data-variant='hubNewReminderDialog'] {
			height: auto;
			min-height: 100vh;
			padding: var(--hx-space-20);
			border: 0;
			border-radius: 0;
		}

		.dialog-frame[data-variant='hubNewReminderDialog'] .dialog-frame-body {
			margin: 0;
			background: none;
		}
	}
</style>
