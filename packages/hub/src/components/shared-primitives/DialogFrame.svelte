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
		HubNotificationSettingsDialog: { title: 'Notifications', variant: 'notification-settings' }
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
		variant?: 'notification-settings';
		children?: Snippet;
	} = $props();
</script>

{#snippet scheduledActions()}
	{#if scheduleLabel}<ScheduleButton label={scheduleLabel} />{/if}
	{#if closeLabel}<CloseIconButton label={closeLabel} />{/if}
{/snippet}

<hx-section class="dialog-frame" data-harness-component="dialog-frame" data-variant={variant}>
	{#if variant === 'notification-settings'}
		<hx-div class="dialog-frame-handle" aria-hidden="true"
			><hx-div class="dialog-frame-grip"></hx-div></hx-div
		>
	{/if}
	<PageHeader
		{title}
		subtitle={subtitle ?? summary}
		variant={variant ?? 'panel'}
		actions={actions ?? (scheduleLabel || closeLabel ? scheduledActions : undefined)}
	/>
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

	.dialog-frame-handle {
		display: none;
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

		.dialog-frame[data-variant='notification-settings'] .dialog-frame-handle {
			display: flex;
			justify-content: center;
			padding: var(--hx-space-10) 0 var(--hx-space-4);
		}

		.dialog-frame-grip {
			width: var(--hx-space-40);
			height: var(--hx-space-5);
			border-radius: var(--hx-radius-pill);
			background: var(--hx-color-border-strong);
		}
	}
</style>
