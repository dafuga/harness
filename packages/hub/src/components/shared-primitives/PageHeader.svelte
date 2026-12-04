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
		}
	} satisfies Record<string, PageHeaderProps>;
</script>

<script lang="ts">
	import PageHeaderActions from './PageHeaderActions.svelte';
	import PageHeaderBaseStyles from './PageHeaderBaseStyles.svelte';
	import PageHeaderDialogStyles from './PageHeaderDialogStyles.svelte';
	import PageHeaderPageStyles from './PageHeaderPageStyles.svelte';

	let {
		title,
		subtitle,
		actions,
		leading,
		variant = 'panel',
		closeLabel,
		primaryLabel
	}: PageHeaderProps = $props();
</script>

{#snippet exampleActions()}
	<ScheduleButton label="Schedule" />
	<CloseIconButton label="Close" />
{/snippet}

{#snippet inviteActions()}
	<CloseIconButton label="Close" variant="plain" />
{/snippet}

{#snippet reviewActions()}
	<hx-button type="button" class="review-close" aria-label="Close">
		<hx-svg
			width="16"
			height="16"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			aria-hidden="true"
		>
			<hx-svg-path d="M6 6l12 12M18 6L6 18"></hx-svg-path>
		</hx-svg>
	</hx-button>
{/snippet}

{#snippet planDetailActions()}
	<hx-button type="button" class="plan-detail-close" aria-label="Close">
		<hx-svg
			width="14"
			height="14"
			viewBox="0 0 14 14"
			fill="none"
			stroke="currentColor"
			stroke-width="1.8"
			stroke-linecap="round"
			aria-hidden="true"
		>
			<hx-svg-path d="M2 2l10 10M12 2L2 12"></hx-svg-path>
		</hx-svg>
	</hx-button>
{/snippet}

{#snippet viewerActions()}
	<hx-button type="button" class="docked-close" aria-label="Close">
		<hx-svg
			width="14"
			height="14"
			viewBox="0 0 14 14"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			aria-hidden="true"
		>
			<hx-svg-path d="M2 2l10 10M12 2L2 12"></hx-svg-path>
		</hx-svg>
	</hx-button>
{/snippet}

{#if variant === 'toolbar'}
	<PageHeaderToolbar {title} {leading} {actions} />
{:else}
	<PageHeaderBaseStyles />
	<PageHeaderDialogStyles />
	<PageHeaderPageStyles />
	<hx-section data-harness-component="page-header" class="page-header" data-variant={variant}>
		{#if variant === 'notification-settings'}
			<hx-div class="page-header-mark" aria-hidden="true">
				<hx-svg
					width="16"
					height="16"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<hx-svg-path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"></hx-svg-path>
					<hx-svg-path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"></hx-svg-path>
				</hx-svg>
			</hx-div>
		{/if}
		<hx-div class="page-header-copy">
			{#if variant === 'page' || variant === 'title' || variant === 'vault-approval' || variant === 'heading' || variant === 'plan-detail'}
				<hx-h1 class="page-header-title">{title}</hx-h1>
			{:else}
				<hx-h2 class="page-header-title">{title}</hx-h2>
			{/if}
			{#if subtitle}
				<hx-p class="page-header-subtitle">{subtitle}</hx-p>
			{/if}
		</hx-div>
		{#if actions}
			<hx-div class="page-header-actions">
				{@render actions()}
			</hx-div>
		{:else if variant === 'plans-page' || variant === 'agents-dialog'}
			<hx-div class="page-header-actions">
				<PageHeaderActions {variant} {primaryLabel} {closeLabel} />
			</hx-div>
		{/if}
	</hx-section>
{/if}
