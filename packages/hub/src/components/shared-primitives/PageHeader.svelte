<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_laftdpmrbz -->
<script module lang="ts">
	import CloseIconButton from './CloseIconButton.svelte';
	import ScheduleButton from './ScheduleButton.svelte';
	import PageHeaderToolbar, { example as toolbarExample } from './PageHeaderToolbar.svelte';
	import type { PageHeaderProps } from './PageHeader.types';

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
		},
		VaultAddLoginDialog: {
			title: 'Add login',
			variant: 'vault-add-login',
			get actions() {
				return addLoginActions;
			}
		}
	} satisfies Record<string, PageHeaderProps>;
</script>

<script lang="ts">
	import PageHeaderActions from './PageHeaderActions.svelte';
	import PageHeaderBaseStyles from './PageHeaderBaseStyles.svelte';
	import PageHeaderDialogStyles from './PageHeaderDialogStyles.svelte';
	import PageHeaderPageStyles from './PageHeaderPageStyles.svelte';
	import PageHeaderPlansDialogStyles from './PageHeaderPlansDialogStyles.svelte';
	import PageHeaderViewSpecStyles from './PageHeaderViewSpecStyles.svelte';
	import PageHeaderWorkDialogStyles from './PageHeaderWorkDialogStyles.svelte';
	import PageHeaderVaultStyles from './PageHeaderVaultStyles.svelte';
	import PageHeaderDetailStyles from './PageHeaderDetailStyles.svelte';
	import PageHeaderAnswerStyles from './PageHeaderAnswerStyles.svelte';
	import PageHeaderMark from './PageHeaderMark.svelte';

	let {
		title,
		subtitle,
		actions,
		leading,
		variant = 'panel',
		closeLabel,
		primaryLabel,
		status
	}: PageHeaderProps = $props();
</script>

{#snippet exampleActions()}
	<ScheduleButton label="Schedule" />
	<CloseIconButton label="Close" />
{/snippet}

{#snippet inviteActions()}
	<CloseIconButton label="Close" variant="plain" />
{/snippet}

{#snippet addLoginActions()}
	<PageHeaderActions variant="vault-add-login" label="Close" />
{/snippet}

{#snippet reviewActions()}
	<PageHeaderActions variant="vault-approval" label="Close" />
{/snippet}

{#snippet planDetailActions()}
	<PageHeaderActions variant="plan-detail" label="Close" />
{/snippet}

{#snippet computerDetailActions()}{/snippet}

{#snippet newProjectActions()}
	<PageHeaderActions variant="new-project-dialog" closeLabel="Close" />
{/snippet}

{#snippet viewerActions()}
	<PageHeaderActions variant="docked" label="Close" />
{/snippet}

{#if variant === 'toolbar'}
	<PageHeaderToolbar {title} {leading} {actions} />
{:else}
	<PageHeaderBaseStyles />
	<PageHeaderDialogStyles />
	<PageHeaderPageStyles />
	<PageHeaderPlansDialogStyles />
	<PageHeaderViewSpecStyles />
	<PageHeaderWorkDialogStyles />
	<PageHeaderVaultStyles />
	<PageHeaderDetailStyles />
	<PageHeaderAnswerStyles />
	<hx-section data-harness-component="page-header" class="page-header" data-variant={variant}>
		<PageHeaderMark {variant} />
		<hx-div class="page-header-copy">
			{#if variant === 'page' || variant === 'title' || variant === 'vault-approval' || variant === 'vault-add-login' || variant === 'heading' || variant === 'plan-detail' || variant === 'computer-detail' || variant === 'other-answer-dialog' || variant === 'work-dialog'}
				<hx-h1 class="page-header-title">{title}</hx-h1>
			{:else}
				<hx-h2 class="page-header-title">{title}</hx-h2>
			{/if}
			{#if subtitle}
				<hx-p class="page-header-subtitle">{subtitle}</hx-p>
			{/if}
			{#if status}
				<hx-span class="page-header-status">
					<hx-svg viewBox="0 0 10 10" aria-hidden="true" focusable="false">
						<hx-svg-circle cx="5" cy="5" r="4" fill="none" stroke="currentColor" stroke-width="2" />
					</hx-svg>
					{status}
				</hx-span>
			{/if}
		</hx-div>
		{#if actions}
			<hx-div class="page-header-actions">
				{@render actions()}
			</hx-div>
		{:else if variant === 'plans-page' || variant === 'plans-dialog' || variant === 'agents-dialog' || variant === 'view-spec-dialog' || variant === 'work-dialog'}
			<hx-div class="page-header-actions">
				<PageHeaderActions {variant} {primaryLabel} {closeLabel} />
			</hx-div>
		{/if}
	</hx-section>
{/if}
