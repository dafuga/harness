<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_laftdpmrbz -->
<script module lang="ts">
	import { example, examples as baseExamples } from './PageHeader.examples';

	export { example };

	export const examples = {
		...baseExamples,
		HubRemindersPage: {
			variant: 'status-strip',
			title: 'Reminders',
			items: [
				{
					text: 'Laptop overloaded',
					count: '1',
					phoneName: '1 laptop overloaded',
					tone: 'warning',
					icon: 'laptop'
				},
				{ text: '3 need you', count: '3', phoneName: '3 need you', tone: 'need', icon: 'dot' },
				{
					text: '2 reminders due',
					count: '2',
					phoneName: '2 reminders due',
					tone: 'warning',
					icon: 'bell'
				},
				{
					text: '1 login needed',
					count: '1',
					phoneName: '1 login needed',
					tone: 'info',
					icon: 'login'
				}
			]
		}
	};
</script>

<script lang="ts">
	import PageHeaderToolbar from './PageHeaderToolbar.svelte';
	import type { PageHeaderProps, PageHeaderVariant } from './PageHeader.types';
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
	import PageHeaderPhoneConnection from './PageHeader.PhoneConnection.svelte';
	import PageHeaderAccountMenu from './PageHeader.AccountMenu.svelte';
	import PageHeaderGameSettings from './PageHeader.GameSettings.svelte';
	import PageHeaderFilter from './PageHeader.Filter.svelte';
	import PageHeaderTrackerInboxDetail from './PageHeader.TrackerInboxDetail.svelte';
	import PageHeaderThread from './PageHeader.Thread.svelte';
	import PageHeaderDeploy from './PageHeader.Deploy.svelte';
	import PageHeaderModelPicker from './PageHeader.ModelPicker.svelte';
	import PageHeaderVaultBackup from './PageHeaderVaultBackup.svelte';

	type StripItem = {
		text: string;
		count: string;
		phoneName: string;
		tone: 'warning' | 'need' | 'info';
		icon: 'laptop' | 'bell' | 'login' | 'dot';
	};

	let {
		title,
		subtitle,
		actions,
		leading,
		variant = 'panel',
		closeLabel,
		primaryLabel,
		status,
		project,
		issueId,
		overline,
		onClose,
		items = []
	}: Omit<PageHeaderProps, 'variant'> & {
		variant?: PageHeaderVariant | 'status-strip';
		items?: StripItem[];
	} = $props();
</script>

{#snippet icon(kind: string, phone: boolean)}
	<hx-svg
		class="strip-icon"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="1.8"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
		focusable="false"
	>
		{#if kind === 'laptop'}
			<hx-svg-rect x="3" y="4" width="18" height="12" rx={phone ? 2 : 1}></hx-svg-rect>
			<hx-svg-path d={phone ? 'M8 20h8M12 16v4' : 'M8 20h8'}></hx-svg-path>
		{:else if kind === 'bars'}
			<hx-svg-rect x="3" y="4" width="5" height="16" rx="1"></hx-svg-rect>
			<hx-svg-rect x="10" y="4" width="5" height="10" rx="1"></hx-svg-rect>
			<hx-svg-rect x="17" y="4" width="4" height="13" rx="1"></hx-svg-rect>
		{:else if kind === 'bell'}
			<hx-svg-path
				d={phone ? 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z' : 'M6 16V11a6 6 0 0112 0v5l2 2H4z'}
			></hx-svg-path>
			{#if phone}<hx-svg-path d="M10 20a2 2 0 0 0 4 0"></hx-svg-path>{/if}
		{:else}
			<hx-svg-path d={phone ? 'M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4' : 'M14 4h6v16h-6'}
			></hx-svg-path>
			<hx-svg-path d={phone ? 'M4 12h11M11 8l4 4-4 4' : 'M10 8l4 4-4 4M14 12H3'}></hx-svg-path>
		{/if}
	</hx-svg>
{/snippet}

{#if variant === 'status-strip'}
	<hx-section data-harness-component="page-header" class="page-header" data-variant={variant}>
		<hx-h1 class="strip-title">{title}</hx-h1>
		<hx-div class="strip-chips">
			{#each items as item (item.text)}
				<hx-span class="strip-chip strip-{item.tone}">
					{#if item.icon === 'dot'}
						<hx-span class="strip-dot"></hx-span>
					{:else}
						{@render icon(item.icon, false)}
					{/if}
					{item.text}
				</hx-span>
			{/each}
		</hx-div>
		<hx-div class="strip-buttons">
			{#each items as item (item.text)}
				<hx-button type="button" class="strip-button" aria-label={item.phoneName}>
					{@render icon(item.icon === 'dot' ? 'bars' : item.icon, true)}
					<hx-span class="strip-count">{item.count}</hx-span>
				</hx-button>
			{/each}
		</hx-div>
	</hx-section>
{:else if variant === 'toolbar'}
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
	{#if variant === 'model-picker-dialog'}
		<PageHeaderModelPicker />
	{/if}
	<hx-section data-harness-component="page-header" class="page-header" data-variant={variant}>
		<PageHeaderMark {variant} />
		<hx-div class="page-header-copy">
			{#if variant === 'deploy-dialog'}
				<PageHeaderDeploy {overline} />
			{/if}
			{#if variant === 'tracker-inbox-detail-dialog'}
				<PageHeaderTrackerInboxDetail {title} {project} {issueId} {status} />
			{:else}
				{#if variant === 'page' || variant === 'title' || variant === 'vault-approval' || variant === 'vault-add-login' || variant === 'vault-import' || variant === 'heading' || variant === 'plan-detail' || variant === 'computer-detail' || variant === 'other-answer-dialog' || variant === 'work-dialog'}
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
							<hx-svg-circle
								cx="5"
								cy="5"
								r="4"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
							/>
						</hx-svg>
						{status}
					</hx-span>
				{/if}
			{/if}
		</hx-div>
		{#if variant === 'phone-connection-dialog'}
			<PageHeaderPhoneConnection {actions} {closeLabel} />
		{:else if variant === 'account-menu-dialog'}
			<PageHeaderAccountMenu {actions} {closeLabel} />
		{:else if variant === 'game-settings-page'}
			<PageHeaderGameSettings {actions} {closeLabel} />
		{:else if variant === 'filter-dialog'}
			<PageHeaderFilter {actions} {closeLabel} />
		{:else if variant === 'thread-page'}
			<PageHeaderThread {actions} {closeLabel} {onClose} />
		{:else if variant === 'vault-backup-dialog'}
			<PageHeaderVaultBackup {actions} {closeLabel} {onClose} />
		{:else if actions}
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

<style>
	[data-harness-component='page-header'].page-header[data-variant='status-strip'] {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		box-sizing: border-box;
		height: 64px;
		margin: 0;
		padding: 0 var(--hx-space-24);
		background: transparent;
		border: 0;
		border-bottom: 1px solid var(--hx-color-border);
		border-radius: 0;
	}
	.strip-title {
		margin: 0;
		font-size: 1.125rem;
		font-weight: 600;
		line-height: 1.4;
		letter-spacing: normal;
		color: var(--hx-color-text);
	}
	.strip-chips {
		display: flex;
		gap: 8px;
	}
	.strip-chip {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		box-sizing: border-box;
		height: 36px;
		padding: 0 12px;
		border: 1px solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-pill);
		font-size: 0.6875rem;
		font-weight: 400;
		letter-spacing: normal;
		line-height: 1.4;
		color: var(--hx-color-text);
		white-space: nowrap;
	}
	.strip-warning {
		background: var(--hx-color-warning-soft);
	}
	.strip-need {
		background: var(--hx-color-chip-need);
	}
	.strip-info {
		background: var(--hx-color-info-soft);
	}
	.strip-dot {
		display: block;
		flex: none;
		width: 6px;
		height: 7px;
		border-radius: 50%;
		background: var(--hx-color-error-fill);
	}
	.strip-icon {
		flex: none;
		width: 14px;
		height: 14px;
		color: var(--hx-color-text);
	}
	.strip-buttons {
		display: none;
	}
	.strip-button {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 4px;
		box-sizing: border-box;
		width: 44px;
		height: 44px;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--hx-color-text);
	}
	.strip-count {
		font-size: 0.6875rem;
		font-weight: 700;
		line-height: 18px;
	}
	@media (max-width: 600px) {
		[data-harness-component='page-header'].page-header[data-variant='status-strip'] {
			height: 56px;
			padding: 0 8px 0 16px;
		}
		.strip-title {
			font-size: 1.25rem;
			font-weight: 700;
			line-height: 1.2;
		}
		.strip-chips {
			display: none;
		}
		.strip-buttons {
			display: flex;
		}
	}
</style>
