<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_laftdpmrbz -->
<script module lang="ts">
	import CloseIconButton from './CloseIconButton.svelte';
	import ScheduleButton from './ScheduleButton.svelte';
	import PageHeaderToolbar, { example as toolbarExample } from './PageHeaderToolbar.svelte';

	type PageHeaderVariant =
		| 'panel'
		| 'dialog'
		| 'page'
		| 'title'
		| 'toolbar'
		| 'takeover'
		| 'docked'
		| 'notification-settings'
		| 'vault-approval'
		| 'heading'
		| 'agents-dialog'
		| 'plans-page'
		| 'plans-dialog'
		| 'plan-detail'
		| 'computer-detail'
		| 'new-project-dialog'
		| 'confirm-answer-dialog'
		| 'other-answer-dialog'
		| 'view-spec-dialog'
		| 'work-dialog';

	export const example = {
		title: 'Scheduled tasks',
		subtitle: '6 upcoming · 5 routines',
		get actions() {
			return exampleActions;
		}
	};
	export const examples = {
		HubAgentsPage: { title: 'Agents', variant: 'title' },
		get VaultRequestsPage() {
			return { ...toolbarExample, variant: 'toolbar' as const };
		},
		HubInviteDialog: {
			title: 'Invite someone',
			variant: 'dialog',
			get actions() {
				return inviteActions;
			}
		},
		HubSettingsHomePage: { title: 'Settings', variant: 'page' },
		PrivateTakeoverDialog: {
			title: 'The agent needs you to enter a password',
			variant: 'takeover'
		},
		HubBrowserViewerDialog: {
			title: 'Browser viewer',
			variant: 'docked',
			get actions() {
				return viewerActions;
			}
		},
		HubNotificationSettingsDialog: { title: 'Notifications', variant: 'notification-settings' },
		VaultRequestReviewDialog: {
			title: 'Review request',
			variant: 'vault-approval',
			get actions() {
				return reviewActions;
			}
		},
		HubMembersPage: { title: 'Members of Harness', variant: 'heading' },
		HubAgentsDialog: {
			title: 'Agents',
			subtitle: '3 working · 6 agents on 3 computers',
			variant: 'agents-dialog',
			closeLabel: 'Close'
		},
		HubPlansPage: {
			title: 'Plans',
			subtitle: '4 open · 1 done',
			variant: 'plans-page',
			primaryLabel: 'New plan',
			closeLabel: 'Close'
		},
		HubPlanDetailDialog: {
			title: '[plan title]',
			subtitle: '[project name] · [state label]',
			variant: 'plan-detail',
			get actions() {
				return planDetailActions;
			}
		},
		HubComputerDetailDialog: {
			title: '{computer name}',
			status: '{status}',
			variant: 'computer-detail',
			get actions() {
				return computerDetailActions;
			}
		},
		HubNewProjectDialog: {
			title: 'New project',
			variant: 'new-project-dialog',
			get actions() {
				return newProjectActions;
			}
		},
		HubConfirmAnswerDialog: { title: 'Confirm answer', variant: 'confirm-answer-dialog' },
		HubOtherAnswerDialog: { title: 'Other answer', variant: 'other-answer-dialog' },
		HubPlansDialog: {
			title: 'Plans',
			subtitle: '4 open · 1 done',
			variant: 'plans-dialog',
			primaryLabel: 'New plan',
			closeLabel: 'Close'
		},
		HubViewSpecDialog: {
			title: 'Spec review',
			subtitle: 'Notes app · notification-service.md · PR 12',
			variant: 'view-spec-dialog',
			closeLabel: 'Close'
		},
		HubWorkDialog: {
			title: 'Work in progress',
			subtitle: '12 tasks across 6 projects',
			variant: 'work-dialog',
			closeLabel: '×'
		}
	} satisfies Record<
		string,
		{
			title: string;
			subtitle?: string;
			status?: string;
			variant?: PageHeaderVariant;
			actions?: Snippet;
			primaryLabel?: string;
			closeLabel?: string;
		}
	>;
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		title,
		subtitle,
		actions,
		leading,
		variant = 'panel',
		closeLabel,
		primaryLabel,
		status
	}: {
		title: string;
		subtitle?: string;
		status?: string;
		actions?: Snippet;
		leading?: Snippet;
		variant?: PageHeaderVariant;
		closeLabel?: string;
		primaryLabel?: string;
	} = $props();
</script>

{#snippet exampleActions()}
	<ScheduleButton label="Schedule" />
	<CloseIconButton label="Close" />
{/snippet}

{#snippet inviteActions()}
	<CloseIconButton label="Close" variant="plain" />
{/snippet}

{#snippet reviewActions()}
	<button type="button" class="review-close" aria-label="Close">
		<svg
			width="16"
			height="16"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg
		>
	</button>
{/snippet}

{#snippet planDetailActions()}
	<button type="button" class="plan-detail-close" aria-label="Close">
		<svg
			width="14"
			height="14"
			viewBox="0 0 14 14"
			fill="none"
			stroke="currentColor"
			stroke-width="1.8"
			stroke-linecap="round"
			aria-hidden="true"><path d="M2 2l10 10M12 2L2 12" /></svg
		>
	</button>
{/snippet}

{#snippet computerDetailActions()}{/snippet}

{#snippet newProjectActions()}
	<button type="button" class="new-project-close" aria-label="Close">
		<svg
			width="14"
			height="14"
			viewBox="0 0 14 14"
			fill="none"
			stroke="currentColor"
			stroke-width="1.8"
			stroke-linecap="round"
			aria-hidden="true"
			focusable="false"><path d="M3 3l8 8M11 3l-8 8" /></svg
		>
	</button>
{/snippet}

{#snippet viewerActions()}
	<button type="button" class="docked-close" aria-label="Close">
		<svg
			width="14"
			height="14"
			viewBox="0 0 14 14"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			aria-hidden="true"><path d="M2 2l10 10M12 2L2 12" /></svg
		>
	</button>
{/snippet}

{#if variant === 'toolbar'}
	<PageHeaderToolbar {title} {leading} {actions} />
{:else}
	<hx-section data-harness-component="page-header" class="page-header" data-variant={variant}>
		{#if variant === 'confirm-answer-dialog'}
			<hx-div class="page-header-mark" aria-hidden="true">
				<svg
					width="16"
					height="16"
					viewBox="0 0 16 16"
					fill="none"
					stroke="currentColor"
					stroke-width="1.8"
					stroke-linecap="round"
					stroke-linejoin="round"
					><circle cx="8" cy="8" r="6.2" /><path d="M5.3 8.2l1.8 1.8 3.6-3.8" /></svg
				>
			</hx-div>
		{/if}
		{#if variant === 'notification-settings'}
			<hx-div class="page-header-mark" aria-hidden="true">
				<svg
					width="16"
					height="16"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
					><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path
						d="M10.3 21a1.94 1.94 0 0 0 3.4 0"
					/></svg
				>
			</hx-div>
		{/if}
		<hx-div class="page-header-copy">
			{#if variant === 'page' || variant === 'title' || variant === 'vault-approval' || variant === 'heading' || variant === 'plan-detail' || variant === 'computer-detail' || variant === 'other-answer-dialog' || variant === 'work-dialog'}
				<hx-h1 class="page-header-title">{title}</hx-h1>
			{:else}
				<hx-h2 class="page-header-title">{title}</hx-h2>
			{/if}
			{#if subtitle}
				<hx-p class="page-header-subtitle">{subtitle}</hx-p>
			{/if}
			{#if status}
				<span class="page-header-status">
					<svg viewBox="0 0 10 10" aria-hidden="true" focusable="false"
						><circle cx="5" cy="5" r="4" fill="none" stroke="currentColor" stroke-width="2" /></svg
					>
					{status}
				</span>
			{/if}
		</hx-div>
		{#if actions}
			<hx-div class="page-header-actions">
				{@render actions()}
			</hx-div>
		{:else if variant === 'plans-page'}
			<hx-div class="page-header-actions">
				{#if primaryLabel}
					<button type="button" class="plans-new">
						<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"
							><path
								d="M8 3v10M3 8h10"
								stroke="currentColor"
								stroke-width="1.8"
								fill="none"
								stroke-linecap="round"
							/></svg
						>
						{primaryLabel}
					</button>
				{/if}
				<button type="button" class="plans-close" aria-label={closeLabel}>
					<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"
						><path
							d="M4 4l8 8M12 4l-8 8"
							stroke="currentColor"
							stroke-width="1.8"
							fill="none"
							stroke-linecap="round"
						/></svg
					>
				</button>
			</hx-div>
		{:else if variant === 'plans-dialog'}
			<hx-div class="page-header-actions">
				{#if primaryLabel}
					<button type="button" class="plans-dialog-new">{primaryLabel}</button>
				{/if}
				<button type="button" class="plans-dialog-close" aria-label={closeLabel}>
					<svg
						width="14"
						height="14"
						viewBox="0 0 14 14"
						fill="none"
						stroke="currentColor"
						stroke-width="1.6"
						stroke-linecap="round"
						aria-hidden="true"
						focusable="false"><path d="M3 3l8 8M11 3l-8 8" /></svg
					>
				</button>
			</hx-div>
		{:else if variant === 'agents-dialog'}
			<hx-div class="page-header-actions">
				<button type="button" class="agents-close" aria-label={closeLabel}>
					<svg
						width="14"
						height="14"
						viewBox="0 0 16 16"
						fill="none"
						stroke="currentColor"
						stroke-width="1.6"
						stroke-linecap="round"
						aria-hidden="true"
						focusable="false"><path d="M4 4l8 8M12 4l-8 8" /></svg
					>
				</button>
			</hx-div>
		{:else if variant === 'view-spec-dialog'}
			<hx-div class="page-header-actions">
				<button type="button" class="view-spec-close" aria-label={closeLabel}>×</button>
			</hx-div>
		{:else if variant === 'work-dialog'}
			<hx-div class="page-header-actions">
				<button type="button" class="work-dialog-close" aria-label={closeLabel}>
					<svg
						width="14"
						height="14"
						viewBox="0 0 14 14"
						fill="none"
						stroke="currentColor"
						stroke-width="1.8"
						stroke-linecap="round"
						aria-hidden="true"
						focusable="false"><path d="M2 2l10 10M12 2L2 12" /></svg
					>
				</button>
			</hx-div>
		{/if}
	</hx-section>
{/if}

<style>
	.page-header {
		position: relative;
		box-sizing: border-box;
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--hx-space-16);
		width: 100%;
		padding: var(--hx-space-22) var(--hx-space-24) var(--hx-space-18);
		background: var(--hx-color-surface);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
		color: var(--hx-color-text);
	}
	.page-header-copy {
		flex: 1 1 auto;
		min-width: 0;
	}
	.page-header-title {
		margin: 0;
		font-size: var(--hx-type-size-lg);
		font-weight: var(--hx-style-weight-bold);
		line-height: var(--hx-style-leading-snug);
		overflow-wrap: anywhere;
	}
	.page-header-subtitle {
		margin: var(--hx-space-4) 0 0;
		font-size: var(--hx-type-size-compact);
		line-height: var(--hx-space-18);
		color: var(--hx-color-text-muted);
	}
	.page-header-actions {
		display: flex;
		flex: 0 0 auto;
		align-items: center;
		gap: var(--hx-space-8);
	}
	.page-header[data-variant='panel'] .page-header-title {
		line-height: calc(var(--hx-space-24) + var(--hx-border-thin));
	}
	.page-header[data-variant='title'] {
		padding: 0;
		border: 0;
		background: var(--hx-color-background);
	}
	.page-header[data-variant='title'] .page-header-title {
		white-space: nowrap;
		font-weight: var(--hx-style-weight-semibold);
		line-height: var(--hx-style-leading-none);
		letter-spacing: var(--hx-style-tracking-tight);
	}
	.page-header[data-variant='page'] {
		min-height: var(--hx-space-64);
		align-items: center;
		padding: 0 var(--hx-space-32);
		background: var(--hx-color-background);
	}
	.page-header[data-variant='dialog'] {
		align-items: center;
		padding: var(--hx-space-18) var(--hx-space-18) var(--hx-space-16) var(--hx-space-24);
		border-color: var(--hx-color-option-line);
		color: var(--hx-color-text-dialog);
	}
	.page-header[data-variant='dialog'] .page-header-title {
		font-size: calc((var(--hx-type-size-lg) + var(--hx-type-size-xl)) / 2);
		font-weight: calc((var(--hx-style-weight-semibold) + var(--hx-style-weight-bold)) / 2);
		line-height: normal;
	}
	.page-header[data-variant='docked'] {
		align-items: center;
		padding: var(--hx-space-20) var(--hx-space-24);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		background: var(--hx-color-surface);
		color: var(--hx-color-text-dialog);
	}
	.page-header[data-variant='docked'] .page-header-title {
		font-size: var(--hx-type-size-lg);
		font-weight: var(--hx-style-weight-bold);
		line-height: normal;
		white-space: nowrap;
	}
	.docked-close {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: var(--hx-space-32);
		height: var(--hx-space-32);
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0;
		color: var(--hx-color-text-dialog);
		background: transparent;
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-small);
		cursor: pointer;
	}
	.page-header[data-variant='notification-settings'] {
		align-items: center;
		justify-content: flex-start;
		gap: var(--hx-space-10);
		padding: var(--hx-space-22) var(--hx-space-28) var(--hx-space-18);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		background: var(--hx-color-surface);
		color: var(--hx-color-text-dialog);
	}
	.page-header[data-variant='notification-settings'] .page-header-mark {
		box-sizing: border-box;
		display: flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: var(--hx-space-32);
		height: var(--hx-space-32);
		border: var(--hx-border-thin) solid var(--hx-color-ask-line);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-ask-head);
	}
	.page-header[data-variant='notification-settings'] .page-header-title {
		font-size: var(--hx-type-size-xl);
		font-weight: var(--hx-style-weight-bold);
		line-height: normal;
		white-space: nowrap;
	}
	.page-header[data-variant='confirm-answer-dialog'] {
		align-items: center;
		justify-content: flex-start;
		gap: var(--hx-space-10);
		padding: var(--hx-space-20) var(--hx-space-24) var(--hx-space-4);
		border-bottom: 0;
		background: var(--hx-color-surface);
		color: var(--hx-color-text-dialog);
	}
	.page-header[data-variant='confirm-answer-dialog'] .page-header-mark {
		box-sizing: border-box;
		display: flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: var(--hx-space-32);
		height: var(--hx-space-32);
		border: var(--hx-border-thin) solid var(--hx-color-ask-line);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-primary-soft);
	}
	.page-header[data-variant='confirm-answer-dialog'] .page-header-mark svg {
		display: block;
		flex: none;
		width: var(--hx-space-16);
		height: var(--hx-space-16);
		color: var(--hx-color-primary-ink);
	}
	.page-header[data-variant='confirm-answer-dialog'] .page-header-title {
		margin: 0;
		font-size: calc((var(--hx-type-size-base) + var(--hx-type-size-lg)) / 2);
		font-weight: var(--hx-style-weight-bold);
		line-height: 1.3;
		letter-spacing: var(--hx-style-tracking-normal);
		white-space: nowrap;
	}
	.page-header[data-variant='other-answer-dialog'] {
		align-items: flex-start;
		padding: var(--hx-space-22) var(--hx-space-24) var(--hx-space-18) var(--hx-space-24);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-option-line);
		border-radius: 0;
		background: var(--hx-color-surface);
		color: var(--hx-color-text-dialog);
	}
	.page-header[data-variant='other-answer-dialog'] .page-header-title {
		margin: 0;
		font-size: var(--hx-type-size-xl);
		font-weight: 650;
		line-height: var(--hx-space-26);
		letter-spacing: normal;
		white-space: nowrap;
	}
	@media (max-width: 600px) {
		.page-header[data-variant='other-answer-dialog'] {
			padding: var(--hx-space-16) var(--hx-space-20) var(--hx-space-12);
			border-bottom: 0;
		}
		.page-header[data-variant='other-answer-dialog'] .page-header-title {
			font-weight: var(--hx-style-weight-bold);
		}
	}
	.page-header[data-variant='takeover'] {
		padding: var(--hx-space-24) var(--hx-space-24) 0;
		border-bottom: 0;
		background: var(--hx-color-surface);
	}
	.page-header[data-variant='takeover'] .page-header-title {
		font-size: var(--hx-type-size-xl);
		font-weight: calc((var(--hx-style-weight-semibold) + var(--hx-style-weight-bold)) / 2);
		line-height: var(--hx-space-26);
	}
	.page-header[data-variant='vault-approval'] {
		align-items: center;
		padding: var(--hx-space-18) var(--hx-space-24);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
	}
	.page-header[data-variant='vault-approval'] .page-header-title {
		font-size: var(--hx-type-size-xl);
		font-weight: var(--hx-style-weight-bold);
		line-height: normal;
		white-space: nowrap;
	}
	.page-header[data-variant='heading'] {
		width: max-content;
		max-width: 100%;
		padding: 0;
		border: 0;
		background: transparent;
	}
	.page-header[data-variant='heading'] .page-header-title {
		font-size: var(--hx-space-28);
		font-weight: var(--hx-style-weight-bold);
		line-height: normal;
		white-space: nowrap;
	}
	.page-header[data-variant='agents-dialog'] {
		align-items: center;
		gap: var(--hx-space-16);
		padding: var(--hx-space-16) var(--hx-space-20) var(--hx-space-16) var(--hx-space-24);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
	}
	.page-header[data-variant='agents-dialog'] .page-header-copy {
		display: flex;
		flex-direction: row;
		align-items: baseline;
		gap: var(--hx-space-14);
	}
	.page-header[data-variant='agents-dialog'] .page-header-title {
		font-size: var(--hx-type-size-xl);
		font-weight: 650;
		line-height: var(--hx-space-24);
		letter-spacing: normal;
		white-space: nowrap;
	}
	.page-header[data-variant='agents-dialog'] .page-header-subtitle {
		margin: 0;
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-regular);
		line-height: normal;
		letter-spacing: normal;
		white-space: nowrap;
		color: var(--hx-color-text-muted);
	}
	.page-header[data-variant='plans-page'] {
		align-items: center;
		padding: var(--hx-space-18) var(--hx-space-24);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
	}
	.page-header[data-variant='plans-page'] .page-header-actions {
		gap: var(--hx-space-10);
	}
	.page-header[data-variant='plans-page'] .page-header-title {
		font-size: var(--hx-type-size-xl);
		font-weight: var(--hx-style-weight-bold);
		line-height: var(--hx-style-leading-tight);
		letter-spacing: var(--hx-style-tracking-normal);
		white-space: nowrap;
	}
	.page-header[data-variant='plans-page'] .page-header-subtitle {
		margin: var(--hx-space-2) 0 0;
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-regular);
		line-height: var(--hx-style-leading-snug);
		letter-spacing: var(--hx-style-tracking-normal);
		white-space: nowrap;
		color: var(--hx-color-text-muted);
	}
	.plans-new {
		box-sizing: content-box;
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: var(--hx-space-6);
		height: var(--hx-space-32);
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0 var(--hx-space-14);
		border: var(--hx-border-thin) solid var(--hx-color-primary-line-strong);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-primary-fill);
		color: var(--hx-color-text);
		font-family: inherit;
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-semibold);
		line-height: normal;
		letter-spacing: var(--hx-style-tracking-normal);
		white-space: nowrap;
		cursor: pointer;
	}
	.plans-new svg {
		display: block;
		flex: none;
		width: var(--hx-space-14);
		height: var(--hx-space-14);
		color: var(--hx-color-text);
	}
	.plans-close {
		box-sizing: content-box;
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: var(--hx-space-32);
		height: var(--hx-space-32);
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0;
		background: var(--hx-color-background);
		border: var(--hx-border-thin) solid var(--hx-color-info-line);
		border-radius: var(--hx-radius-small);
		cursor: pointer;
	}
	.plans-close svg {
		display: block;
		width: var(--hx-space-14);
		height: var(--hx-space-14);
		color: var(--hx-color-chip-grey-text);
	}
	.page-header[data-variant='plans-dialog'] {
		align-items: center;
		padding: 0 0 var(--hx-space-16);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-option-line);
		background: var(--hx-color-surface);
		color: var(--hx-color-text-dialog);
	}
	.page-header[data-variant='plans-dialog'] .page-header-copy {
		display: flex;
		align-items: baseline;
		gap: var(--hx-space-10);
	}
	.page-header[data-variant='plans-dialog'] .page-header-title {
		font-size: var(--hx-type-size-xl);
		font-weight: var(--hx-style-weight-semibold);
		line-height: var(--hx-space-28);
		letter-spacing: var(--hx-style-tracking-normal);
		white-space: nowrap;
	}
	.page-header[data-variant='plans-dialog'] .page-header-subtitle {
		margin: 0;
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-regular);
		line-height: var(--hx-space-18);
		letter-spacing: var(--hx-style-tracking-normal);
		white-space: nowrap;
		color: var(--hx-color-text-muted);
	}
	.page-header[data-variant='plans-dialog'] .page-header-actions {
		gap: var(--hx-space-10);
	}
	.plans-dialog-new {
		box-sizing: border-box;
		display: inline-flex;
		flex: none;
		align-items: center;
		height: calc(var(--hx-space-32) + var(--hx-space-2));
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0 var(--hx-space-14);
		border: var(--hx-border-thin) solid var(--hx-color-text);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-text);
		color: var(--panel);
		font-family: inherit;
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-semibold);
		line-height: normal;
		letter-spacing: var(--hx-style-tracking-normal);
		white-space: nowrap;
		cursor: pointer;
	}
	.plans-dialog-close {
		box-sizing: border-box;
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: calc(var(--hx-space-32) + var(--hx-space-2));
		height: calc(var(--hx-space-32) + var(--hx-space-2));
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0;
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-surface);
		cursor: pointer;
	}
	.plans-dialog-close svg {
		display: block;
		width: var(--hx-space-14);
		height: var(--hx-space-14);
		color: var(--hx-color-text-muted);
	}
	.agents-close {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: var(--hx-space-32);
		height: var(--hx-space-32);
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0;
		background: var(--hx-color-surface-card);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-small);
		cursor: pointer;
	}
	.agents-close svg {
		display: block;
		width: var(--hx-space-14);
		height: var(--hx-space-14);
		color: var(--hx-color-chip-grey-text);
	}
	.review-close {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: var(--hx-space-36);
		height: var(--hx-space-36);
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0;
		color: var(--hx-color-text);
		background: var(--hx-color-surface);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-small);
		cursor: pointer;
	}
	.review-close svg {
		display: block;
		width: var(--hx-space-16);
		height: var(--hx-space-16);
		color: var(--hx-color-text);
	}
	@media (max-width: 600px) {
		.page-header[data-variant='notification-settings'] {
			padding: var(--hx-space-10) var(--hx-space-20) var(--hx-space-14);
		}
		.page-header[data-variant='notification-settings'] .page-header-mark {
			width: var(--hx-space-22);
			height: var(--hx-space-22);
			border: 0;
			border-radius: 0;
			background: transparent;
		}
		.page-header[data-variant='notification-settings'] .page-header-mark svg {
			width: var(--hx-space-22);
			height: var(--hx-space-22);
		}
		.page-header[data-variant='notification-settings'] .page-header-title {
			font-size: var(--hx-space-22);
		}
		.page-header[data-variant='takeover'] {
			padding: var(--hx-space-24) var(--hx-space-18) 0;
		}
		.page-header[data-variant='title'] .page-header-title {
			font-size: var(--hx-type-size-xl);
			font-weight: var(--hx-style-weight-bold);
			line-height: var(--hx-space-22);
			letter-spacing: normal;
		}

		.page-header {
			border-bottom: 0;
		}
		.page-header[data-variant='page'] {
			min-height: 0;
			padding: var(--hx-space-20) var(--hx-space-16) var(--hx-space-14);
			border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
		}
		.page-header[data-variant='page'] .page-header-title,
		.page-header[data-variant='dialog'] .page-header-title {
			font-size: var(--hx-space-26);
			line-height: var(--hx-space-32);
			letter-spacing: -0.01em;
		}
		.page-header[data-variant='dialog'] {
			gap: var(--hx-space-12);
			padding: var(--hx-space-8) var(--hx-space-8) 0 var(--hx-space-20);
			color: var(--hx-color-text);
		}
		.page-header[data-variant='dialog'] .page-header-title {
			font-size: var(--hx-space-22);
			line-height: var(--hx-space-28);
			font-weight: var(--hx-style-weight-bold);
			letter-spacing: normal;
		}
		.page-header[data-variant='docked'] {
			gap: var(--hx-space-12);
			padding: var(--hx-space-12) var(--hx-space-16);
			border-bottom: 0;
		}
		.page-header[data-variant='docked'] .page-header-title {
			font-size: var(--hx-type-size-xl);
		}
		.docked-close {
			width: var(--hx-space-44);
			height: var(--hx-space-44);
			border-radius: var(--hx-radius-large);
		}
		.page-header[data-variant='plans-page'] {
			gap: var(--hx-space-12);
			padding: var(--hx-space-12) var(--hx-space-16);
			border-bottom: 0;
		}
		.page-header[data-variant='plans-page'] .page-header-actions {
			gap: var(--hx-space-6);
		}
		.page-header[data-variant='panel'] {
			align-items: center;
			gap: var(--hx-space-8);
			padding: var(--hx-space-22) var(--hx-space-16) var(--hx-space-12);
		}
		.page-header[data-variant='panel']::before {
			content: '';
			position: absolute;
			inset: var(--hx-space-8) 0 auto;
			width: var(--hx-space-36);
			height: var(--hx-space-4);
			margin-inline: auto;
			border-radius: var(--hx-radius-pill);
			background: var(--hx-color-border-strong);
		}
		.page-header[data-variant='panel'] .page-header-title {
			font-size: var(--hx-type-size-xl);
			line-height: var(--hx-space-26);
		}
		.page-header-subtitle {
			margin-top: var(--hx-space-2);
		}
		.page-header[data-variant='vault-approval'] {
			gap: var(--hx-space-16);
			padding: var(--hx-space-4) var(--hx-space-16) 0;
			border-bottom: 0;
			background: var(--hx-color-background);
		}
		.page-header[data-variant='vault-approval'] .page-header-title {
			line-height: var(--hx-space-26);
		}
		.page-header[data-variant='heading'] {
			width: 100%;
			padding: var(--hx-space-20) var(--hx-space-16) var(--hx-space-16);
			border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
			background: var(--hx-color-background);
		}
		.page-header[data-variant='heading'] .page-header-title {
			font-size: var(--hx-type-size-xl);
			line-height: var(--hx-space-26);
		}
		.review-close {
			width: var(--hx-space-44);
			height: var(--hx-space-44);
			border-radius: var(--hx-radius-pill);
		}
		.review-close svg {
			width: var(--hx-space-18);
			height: var(--hx-space-18);
		}
	}
	@media (max-width: 600px) {
		.page-header[data-variant='agents-dialog'] {
			align-items: flex-start;
			gap: var(--hx-space-12);
			padding: var(--hx-space-8) var(--hx-space-16) var(--hx-space-12);
			border-bottom: 0;
		}
		.page-header[data-variant='agents-dialog'] .page-header-copy {
			display: block;
		}
		.page-header[data-variant='agents-dialog'] .page-header-title {
			font-size: var(--hx-space-22);
			font-weight: var(--hx-style-weight-bold);
			line-height: var(--hx-space-28);
			white-space: normal;
		}
		.page-header[data-variant='agents-dialog'] .page-header-subtitle {
			margin-top: var(--hx-space-2);
			font-size: var(--hx-space-14);
			line-height: var(--hx-space-20);
			white-space: normal;
		}
		.page-header[data-variant='agents-dialog'] .agents-close {
			width: var(--hx-space-44);
			height: var(--hx-space-44);
			border-radius: var(--hx-radius-large);
			border-color: var(--hx-color-border);
			background: var(--hx-color-option);
		}
	}
	.page-header[data-variant='plan-detail'] {
		align-items: flex-start;
		padding: var(--hx-space-22) var(--hx-space-24) var(--hx-space-18);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		background: var(--hx-color-surface);
		color: var(--hx-color-text-dialog);
	}
	.page-header[data-variant='plan-detail'] .page-header-title {
		margin: 0 0 var(--hx-space-6);
		font-size: var(--hx-type-size-xl);
		font-weight: var(--hx-style-weight-bold);
		line-height: var(--hx-space-26);
		letter-spacing: var(--hx-style-tracking-normal);
		white-space: nowrap;
	}
	.page-header[data-variant='plan-detail'] .page-header-subtitle {
		margin: 0;
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-regular);
		line-height: normal;
		letter-spacing: var(--hx-style-tracking-normal);
		white-space: nowrap;
		color: var(--hx-color-text-muted);
	}
	.plan-detail-close {
		box-sizing: border-box;
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: var(--hx-space-32);
		height: var(--hx-space-32);
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: var(--hx-space-1) var(--hx-space-6);
		background: var(--hx-color-surface-card);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-small);
		color: var(--hx-color-text-dialog);
		cursor: pointer;
	}
	.plan-detail-close svg {
		display: block;
		flex: none;
		width: var(--hx-space-14);
		height: var(--hx-space-14);
		color: var(--hx-color-text-dialog);
	}
	.page-header[data-variant='computer-detail'] {
		align-items: flex-start;
		padding: var(--hx-space-22) var(--hx-space-26) var(--hx-space-16);
		border-top: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		background: var(--hx-color-surface);
		color: var(--hx-color-text-dialog);
	}
	.page-header[data-variant='computer-detail'] .page-header-copy {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--hx-space-8);
	}
	.page-header[data-variant='computer-detail'] .page-header-title {
		margin: 0;
		font-size: var(--hx-type-size-xl);
		font-weight: var(--hx-style-weight-bold);
		line-height: var(--hx-style-leading-copy);
		letter-spacing: var(--hx-style-tracking-normal);
		white-space: nowrap;
	}
	.page-header[data-variant='computer-detail'] .page-header-status {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		gap: var(--hx-space-8);
		padding: var(--hx-space-3) var(--hx-space-10);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-chip-grey);
		color: var(--hx-color-text-paused);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-semibold);
		line-height: var(--hx-style-leading-copy);
		letter-spacing: var(--hx-style-tracking-normal);
		white-space: nowrap;
	}
	.page-header[data-variant='computer-detail'] .page-header-status svg {
		display: block;
		flex: none;
		width: var(--hx-space-10);
		height: var(--hx-space-10);
	}
	@media (max-width: 600px) {
		.page-header[data-variant='computer-detail'] .page-header-copy {
			gap: var(--hx-space-4);
		}
		.page-header[data-variant='computer-detail'] .page-header-title {
			font-size: var(--hx-type-size-lg);
			line-height: var(--hx-style-leading-compact);
			white-space: normal;
		}
		.page-header[data-variant='computer-detail'] .page-header-status {
			gap: var(--hx-space-6);
			min-height: var(--hx-space-24);
			padding: var(--hx-space-2) var(--hx-space-10);
		}
		.page-header[data-variant='plan-detail'] {
			padding: var(--hx-space-10) var(--hx-space-16) var(--hx-space-16);
		}
		.page-header[data-variant='plan-detail'] .page-header-title {
			white-space: normal;
		}
		.page-header[data-variant='plan-detail'] .page-header-subtitle {
			font-size: var(--hx-space-14);
			line-height: var(--hx-space-20);
			white-space: normal;
		}
	}
	.page-header[data-variant='view-spec-dialog'] {
		align-items: center;
		padding: var(--hx-space-16) var(--hx-space-24);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		border-radius: 0;
		background: var(--hx-color-surface);
		color: var(--hx-color-text-dialog);
	}
	.page-header[data-variant='view-spec-dialog'] .page-header-title {
		font-size: var(--hx-type-size-lg);
		font-weight: var(--hx-style-weight-bold);
		line-height: var(--hx-style-leading-copy);
		letter-spacing: var(--hx-style-tracking-normal);
		white-space: nowrap;
	}
	.page-header[data-variant='view-spec-dialog'] .page-header-subtitle {
		margin: var(--hx-space-2) 0 0;
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-regular);
		line-height: var(--hx-style-leading-copy);
		letter-spacing: var(--hx-style-tracking-normal);
		white-space: nowrap;
		color: var(--hx-color-text-muted);
	}
	.view-spec-close {
		box-sizing: border-box;
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: var(--hx-space-32);
		height: var(--hx-space-32);
		min-width: var(--hx-space-32);
		min-height: var(--hx-space-32);
		margin: 0;
		padding: 0;
		font-family: inherit;
		font-size: var(--hx-type-size-xl);
		font-weight: var(--hx-style-weight-regular);
		line-height: normal;
		letter-spacing: var(--hx-style-tracking-normal);
		color: var(--hx-color-text-dialog);
		background: var(--hx-color-surface-card);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-small);
		cursor: pointer;
	}
	@media (max-width: 600px) {
		.page-header[data-variant='view-spec-dialog'] {
			align-items: flex-start;
			gap: var(--hx-space-12);
			padding: var(--hx-space-16);
			border-top: 0;
			border-right: 0;
			border-left: 0;
		}
		.page-header[data-variant='view-spec-dialog'] .page-header-subtitle {
			margin: 0;
			font-size: var(--hx-type-size-compact);
			white-space: normal;
		}
		.view-spec-close {
			width: var(--hx-space-44);
			height: var(--hx-space-44);
			min-width: var(--hx-space-44);
			min-height: var(--hx-space-44);
			font-size: var(--hx-type-size-2xl);
			border-radius: var(--hx-radius-large);
		}
	}
	.page-header[data-variant='new-project-dialog'] {
		align-items: center;
		padding: var(--hx-space-18) var(--hx-space-24);
		border-radius: 0;
		border-bottom: var(--hx-border-thin) solid var(--hx-color-option-line);
		background: var(--hx-color-surface);
		color: var(--hx-color-text-dialog);
	}
	.page-header[data-variant='new-project-dialog'] .page-header-title {
		font-size: var(--hx-type-size-lg);
		font-weight: 650;
		line-height: normal;
		letter-spacing: normal;
		white-space: nowrap;
	}
	@media (max-width: 600px) {
		.page-header[data-variant='confirm-answer-dialog'] {
			padding: var(--hx-space-8) var(--hx-space-20) 0;
		}
		.page-header[data-variant='confirm-answer-dialog'] .page-header-mark {
			width: var(--hx-space-22);
			height: var(--hx-space-22);
			border: 0;
			border-radius: 0;
			background: transparent;
		}
		.page-header[data-variant='confirm-answer-dialog'] .page-header-mark svg {
			width: var(--hx-space-22);
			height: var(--hx-space-22);
		}
		.page-header[data-variant='confirm-answer-dialog'] .page-header-title {
			font-size: var(--hx-type-size-xl);
		}
	}
	.new-project-close {
		box-sizing: border-box;
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: var(--hx-space-32);
		height: var(--hx-space-32);
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 0;
		background: transparent;
		color: var(--hx-color-text-muted);
		cursor: pointer;
	}
	.new-project-close svg {
		display: block;
		flex: none;
		width: var(--hx-space-14);
		height: var(--hx-space-14);
		color: var(--hx-color-text-muted);
	}
	@media (max-width: 600px) {
		.page-header[data-variant='new-project-dialog'] {
			align-items: center;
			padding: var(--hx-space-12) var(--hx-space-12) 0 var(--hx-space-20);
			border-bottom: 0;
		}
		.page-header[data-variant='new-project-dialog'] .page-header-title {
			font-size: var(--hx-type-size-xl);
			font-weight: var(--hx-style-weight-bold);
			line-height: var(--hx-space-28);
		}
		.new-project-close {
			width: var(--hx-space-44);
			height: var(--hx-space-44);
			border-radius: var(--hx-radius-pill);
		}
		.new-project-close svg {
			width: var(--hx-space-22);
			height: var(--hx-space-22);
		}
		.page-header[data-variant='plans-dialog'] {
			display: grid;
			grid-template-columns: minmax(0, 1fr) auto;
			grid-template-areas:
				'title close'
				'subtitle new';
			align-items: center;
			gap: var(--hx-space-4) var(--hx-space-12);
			padding: var(--hx-space-4) var(--hx-space-16) var(--hx-space-12);
			border-bottom: 0;
		}
		.page-header[data-variant='plans-dialog'] .page-header-copy,
		.page-header[data-variant='plans-dialog'] .page-header-actions {
			display: contents;
		}
		.page-header[data-variant='plans-dialog'] .page-header-title {
			grid-area: title;
		}
		.page-header[data-variant='plans-dialog'] .page-header-subtitle {
			grid-area: subtitle;
		}
		.page-header[data-variant='plans-dialog'] .plans-dialog-new {
			grid-area: new;
			justify-self: start;
			height: var(--hx-space-44);
		}
		.page-header[data-variant='plans-dialog'] .plans-dialog-close {
			grid-area: close;
			width: var(--hx-space-44);
			height: var(--hx-space-44);
		}
	}
	.page-header[data-variant='work-dialog'] {
		align-items: flex-start;
		gap: var(--hx-space-12);
		padding: var(--hx-space-18) var(--hx-space-20) var(--hx-space-12);
		border: 0;
		background: var(--hx-color-surface);
		color: var(--hx-color-text-dialog);
	}
	.page-header[data-variant='work-dialog'] .page-header-title {
		margin: 0;
		font-size: var(--hx-type-size-lg);
		font-weight: var(--hx-style-weight-bold);
		line-height: normal;
		letter-spacing: var(--hx-style-tracking-normal);
		white-space: nowrap;
	}
	.page-header[data-variant='work-dialog'] .page-header-subtitle {
		margin: var(--hx-space-4) 0 0;
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-regular);
		line-height: normal;
		letter-spacing: var(--hx-style-tracking-normal);
		white-space: nowrap;
		color: var(--hx-color-text-muted);
	}
	.work-dialog-close {
		box-sizing: border-box;
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: var(--hx-space-32);
		height: var(--hx-space-32);
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0;
		color: var(--hx-color-text-dialog);
		background: var(--hx-color-surface-card);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-small);
		cursor: pointer;
	}
	.work-dialog-close svg {
		display: block;
		flex: none;
		width: var(--hx-space-14);
		height: var(--hx-space-14);
		color: var(--hx-color-text-dialog);
	}
	@media (max-width: 600px) {
		.page-header[data-variant='work-dialog'] {
			gap: var(--hx-space-12);
			padding: var(--hx-space-16) var(--hx-space-16) 0;
		}
		.page-header[data-variant='work-dialog'] .page-header-title {
			font-size: var(--hx-type-size-xl);
		}
		.page-header[data-variant='work-dialog'] .page-header-subtitle {
			margin-top: var(--hx-space-2);
			font-size: var(--hx-type-size-compact);
		}
		.work-dialog-close {
			width: var(--hx-space-44);
			height: var(--hx-space-44);
			border-radius: var(--hx-radius-large);
		}
		.work-dialog-close svg {
			width: var(--hx-space-18);
			height: var(--hx-space-18);
		}
	}
</style>
