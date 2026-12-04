<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_qluzdorfdk -->
<script module lang="ts">
	import { examples as headerExamples } from './PageHeader.svelte';
	import { example, fixtures } from './DialogFrame.dimensions';

	export { example };
	export const examples = {
		...fixtures,
		HubBrowserViewerDialog: {
			...headerExamples.HubBrowserViewerDialog,
			variant: 'hubBrowserViewerDialog' as const
		},
		HubAgentsDialog: { ...headerExamples.HubAgentsDialog, variant: 'hubAgentsDialog' as const },
		HubInviteDialog: { ...headerExamples.HubInviteDialog, variant: 'hubInviteDialog' as const },
		HubPlansPage: { ...headerExamples.HubPlansPage, variant: 'hubPlansPage' as const },
		HubPlanDetailDialog: {
			...headerExamples.HubPlanDetailDialog,
			variant: 'hubPlanDetailDialog' as const
		},
		HubPlansDialog: { ...headerExamples.HubPlansPage, variant: 'hubPlansDialog' as const }
	};
</script>

<script lang="ts">
	import PageHeader from './PageHeader.svelte';
	import ScheduleButton from './ScheduleButton.svelte';
	import CloseIconButton from './CloseIconButton.svelte';
	import type { DialogFrameProps } from './DialogFrame.types';
	import { ownsTitle, frameStyle, headerVariantOf, ownActions } from './DialogFrame.dimensions';

	let {
		title,
		subtitle,
		actions,
		summary,
		scheduleLabel,
		closeLabel,
		primaryLabel,
		variant,
		children
	}: DialogFrameProps = $props();

	// Frames whose body owns the title draw no header unless they are given text or actions.
	const hasHeader = $derived(
		!ownsTitle(variant) ||
			Boolean(title || subtitle || summary || actions || scheduleLabel || closeLabel)
	);
	const headerVariant = $derived(headerVariantOf(variant));
	// Headers that draw their own close control keep it; other frames use the scheduled actions.
	const showsScheduledActions = $derived(
		!ownActions.includes(headerVariant) && Boolean(scheduleLabel || closeLabel)
	);
</script>

{#snippet scheduledActions()}
	{#if scheduleLabel}<ScheduleButton label={scheduleLabel} />{/if}
	{#if closeLabel}<CloseIconButton
			label={closeLabel}
			variant={variant === 'vault-approval' ? 'plain' : undefined}
		/>{/if}
{/snippet}

<hx-section
	class="dialog-frame"
	data-harness-component="dialog-frame"
	data-variant={variant}
	style={frameStyle(variant)}
>
	{#if variant === 'notification-settings' || variant === 'vault-approval'}
		<hx-div class="dialog-frame-handle" aria-hidden="true"
			><hx-div class="dialog-frame-grip"></hx-div></hx-div
		>
	{/if}
	{#if hasHeader}
		<PageHeader
			{title}
			{closeLabel}
			{primaryLabel}
			subtitle={subtitle ?? summary}
			variant={headerVariant}
			actions={actions ?? (showsScheduledActions ? scheduledActions : undefined)}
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
		width: var(--frame-width, 520px);
		max-width: 100%;
		height: var(--frame-height, 960px);
		padding: var(--frame-padding, 0);
		border: var(--frame-border, 0);
		border-left: var(--frame-border, 1px solid var(--hx-color-surface-card-line));
		border-radius: var(--frame-radius, 0);
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		overflow: hidden;
	}
	.dialog-frame-body {
		flex: 1 1 0;
		min-width: 0;
		min-height: 0;
		margin: var(--frame-body-margin, 0);
		background: var(--frame-body-background, none);
		overflow: auto;
	}
	.dialog-frame-handle {
		display: none;
	}
	.dialog-frame[data-variant='takeover'] {
		--frame-body-background: var(--hx-color-option);
	}
	.dialog-frame[data-variant='hubNewReminderDialog'] {
		--frame-padding: var(--hx-space-28) var(--hx-space-28) var(--hx-space-24);
		--frame-body-background: var(--hx-color-option);
		--frame-body-margin: calc(var(--hx-space-12) - 1px - var(--hx-space-28))
			calc(var(--hx-space-12) - 1px - var(--hx-space-28))
			calc(var(--hx-space-12) - 1px - var(--hx-space-24));
	}
	.dialog-frame[data-variant='newDeviceAccessDialog'] {
		--frame-padding: var(--hx-space-24) var(--hx-space-24) var(--hx-space-22);
	}
	.dialog-frame[data-variant='hubTaskDetailPage'] {
		--frame-body-margin: var(--hx-space-12) var(--hx-space-12) var(--hx-space-12)
			calc(var(--hx-space-12) - 1px);
	}
	.dialog-frame[data-variant='hubScheduledPage'] {
		--frame-body-margin: calc(var(--hx-space-12) - 1px);
	}
	.dialog-frame[data-variant='hubPlansDialog'] {
		--frame-padding: var(--hx-space-20) var(--hx-space-24) var(--hx-space-24);
	}
	:global(.dialog-frame[data-variant='hubPlansDialog'] .page-header[data-variant='plans-page']) {
		padding: 0 0 var(--hx-space-16);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-option-line);
	}
	:global(.dialog-frame[data-variant='vault-approval'] .page-header) {
		flex: 0 0 auto;
		width: auto;
		height: var(--header-height, 70px);
		margin: var(--header-margin, var(--hx-space-3) var(--hx-space-3) 0);
		padding: var(--header-padding, 0 var(--hx-space-22) var(--hx-space-3));
	}
	:global(.dialog-frame[data-variant='vault-approval'] .close-icon-button[data-variant='plain']) {
		width: var(--close-size, var(--hx-space-36));
		height: var(--close-size, var(--hx-space-36));
		color: var(--close-color, var(--hx-color-text));
		background: var(--hx-color-surface);
		border: var(--close-border, var(--hx-border-thin) solid var(--hx-color-surface-card-line));
		border-radius: var(--close-radius, var(--hx-radius-small));
	}
	:global(
		.dialog-frame[data-variant='vault-approval'] .close-icon-button[data-variant='plain'] svg
	) {
		width: var(--close-icon, var(--hx-space-16));
		height: var(--close-icon, var(--hx-space-16));
	}

	@media (max-width: 600px) {
		.dialog-frame {
			width: 100%;
			height: auto;
			min-height: 100vh;
			border: 0;
			border-radius: 0;
		}
		.dialog-frame-body {
			flex: 1 1 auto;
		}
		.dialog-frame[data-variant='notification-settings'] .dialog-frame-handle,
		.dialog-frame[data-variant='vault-approval'] .dialog-frame-handle {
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
		.dialog-frame[data-variant='vault-approval'] {
			--header-height: auto;
			--header-margin: 0;
			--header-padding: var(--hx-space-4) var(--hx-space-16) 0;
			--close-size: var(--hx-space-44);
			--close-icon: var(--hx-space-18);
			--close-color: var(--hx-color-text-supporting);
			--close-border: var(--hx-border-thin) solid var(--hx-color-border);
			--close-radius: var(--hx-radius-pill);
			background: var(--hx-color-background);
			padding: 0 0 var(--hx-space-24);
		}
		.dialog-frame[data-variant='takeover'] {
			--frame-body-background: var(--hx-color-surface);
		}
		.dialog-frame[data-variant='hubNewReminderDialog'] {
			--frame-padding: var(--hx-space-20);
			--frame-body-margin: calc(var(--hx-space-12) - var(--hx-space-20));
			--frame-body-background: none;
		}
		.dialog-frame[data-variant='hubTaskDetailPage'],
		.dialog-frame[data-variant='hubScheduledPage'] {
			--frame-body-margin: var(--hx-space-12);
		}
	}
</style>
