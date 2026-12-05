<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_3pzocxbeet -->
<script module lang="ts">
	export const example = {
		variant: 'plans-page' as const,
		primaryLabel: 'New plan',
		closeLabel: 'Close'
	};
</script>

<script lang="ts">
	import type { PageHeaderVariant } from './PageHeader.types';

	let {
		variant,
		primaryLabel,
		closeLabel,
		label,
		onClose
	}: {
		variant: PageHeaderVariant;
		primaryLabel?: string;
		closeLabel?: string;
		label?: string;
		onClose?: () => void;
	} = $props();
</script>

{#if variant === 'plans-page'}
	{#if primaryLabel}
		<hx-button type="button" class="plans-new">
			<hx-svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"
				><hx-svg-path
					d="M8 3v10M3 8h10"
					stroke="currentColor"
					stroke-width="1.8"
					fill="none"
					stroke-linecap="round"
				></hx-svg-path></hx-svg
			>
			{primaryLabel}
		</hx-button>
	{/if}
	<hx-button type="button" class="plans-close" aria-label={closeLabel}>
		<hx-svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"
			><hx-svg-path
				d="M4 4l8 8M12 4l-8 8"
				stroke="currentColor"
				stroke-width="1.8"
				fill="none"
				stroke-linecap="round"
			></hx-svg-path></hx-svg
		>
	</hx-button>
{:else if variant === 'plans-dialog'}
	{#if primaryLabel}
		<hx-button type="button" class="plans-dialog-new">{primaryLabel}</hx-button>
	{/if}
	<hx-button type="button" class="plans-dialog-close" aria-label={closeLabel}>
		<hx-svg
			width="14"
			height="14"
			viewBox="0 0 14 14"
			fill="none"
			stroke="currentColor"
			stroke-width="1.6"
			stroke-linecap="round"
			aria-hidden="true"
			focusable="false"><hx-svg-path d="M3 3l8 8M11 3l-8 8" /></hx-svg
		>
	</hx-button>
{:else if variant === 'agents-dialog'}
	<hx-button type="button" class="agents-close" aria-label={closeLabel}>
		<hx-svg
			width="14"
			height="14"
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			stroke-width="1.6"
			stroke-linecap="round"
			aria-hidden="true"
			focusable="false"
		>
			<hx-svg-path d="M4 4l8 8M12 4l-8 8"></hx-svg-path>
		</hx-svg>
	</hx-button>
{:else if variant === 'vault-approval'}
	<hx-button type="button" class="review-close" aria-label={label}>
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
{:else if variant === 'plan-detail'}
	<hx-button type="button" class="plan-detail-close" aria-label={label}>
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
{:else if variant === 'docked'}
	<hx-button type="button" class="docked-close" aria-label={label}>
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
{:else if variant === 'new-project-dialog'}
	<hx-button type="button" class="new-project-close" aria-label={closeLabel} onclick={onClose}>
		<hx-svg
			width="14"
			height="14"
			viewBox="0 0 14 14"
			fill="none"
			stroke="currentColor"
			stroke-width="1.8"
			stroke-linecap="round"
			aria-hidden="true"
			focusable="false"
		>
			<hx-svg-path d="M3 3l8 8M11 3l-8 8"></hx-svg-path>
		</hx-svg>
	</hx-button>
{:else if variant === 'view-spec-dialog'}
	<hx-button type="button" class="view-spec-close" aria-label={closeLabel}>×</hx-button>
{:else if variant === 'work-dialog'}
	<hx-button type="button" class="work-dialog-close" aria-label={closeLabel}>
		<hx-svg
			width="14"
			height="14"
			viewBox="0 0 14 14"
			fill="none"
			stroke="currentColor"
			stroke-width="1.8"
			stroke-linecap="round"
			aria-hidden="true"
			focusable="false"><hx-svg-path d="M2 2l10 10M12 2L2 12" /></hx-svg
		>
	</hx-button>
{:else if variant === 'vault-add-login'}
	<hx-button type="button" class="vault-add-login-close" aria-label={label}>
		<hx-svg
			width="16"
			height="16"
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			aria-hidden="true"
			focusable="false"><hx-svg-path d="M3 3l10 10M13 3L3 13" /></hx-svg
		>
	</hx-button>
{:else if variant === 'vault-import'}
	<hx-button type="button" class="vault-import-close" aria-label={label}>
		<hx-svg
			width="14"
			height="14"
			viewBox="0 0 14 14"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			aria-hidden="true"
			focusable="false"><hx-svg-path d="M2 2l10 10M12 2L2 12" /></hx-svg
		>
	</hx-button>
{/if}
