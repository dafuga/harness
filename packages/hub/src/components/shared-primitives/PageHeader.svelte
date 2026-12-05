<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_laftdpmrbz -->
<script module lang="ts">
	export { example, examples } from './PageHeader.examples';
</script>

<script lang="ts">
	import PageHeaderToolbar from './PageHeaderToolbar.svelte';
	import type { PageHeaderProps } from './PageHeader.types';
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
		onClose
	}: PageHeaderProps = $props();
</script>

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
	/* Confirm answer: the design paints the head on the dialog's white card, not the page surface. */
	:global(
		[data-harness-component='page-header'].page-header[data-variant='confirm-answer-dialog']
	) {
		background: var(--hx-color-surface-card);
	}
	@media (max-width: 600px) {
		:global(
			[data-harness-component='page-header'].page-header[data-variant='confirm-answer-dialog']
		) {
			padding: var(--hx-space-8) var(--hx-space-16) 0;
		}
	}
</style>
