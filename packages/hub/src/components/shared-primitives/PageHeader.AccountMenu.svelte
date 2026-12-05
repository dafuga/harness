<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_vmphknc2by -->
<script lang="ts">
	import type { Snippet } from 'svelte';

	let { actions, closeLabel }: { actions?: Snippet; closeLabel?: string } = $props();
</script>

{#if actions}
	<hx-div class="page-header-actions">
		{@render actions()}
	</hx-div>
{:else if closeLabel}
	<hx-div class="page-header-actions">
		<hx-button type="button" class="account-menu-close" aria-label={closeLabel}>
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
	</hx-div>
{/if}

<style>
	:global {
		[data-harness-component='page-header'].page-header[data-variant='account-menu-dialog'] {
			box-sizing: border-box;
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: var(--hx-space-16);
			padding: var(--hx-space-20) var(--hx-space-24);
			border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			background: var(--hx-color-surface);
			color: var(--hx-color-text-dialog);
		}
		[data-harness-component='page-header'].page-header[data-variant='account-menu-dialog']
			.page-header-title {
			margin: 0;
			font-size: var(--hx-type-size-lg);
			font-weight: var(--hx-style-weight-semibold);
			line-height: normal;
			color: var(--hx-color-text-dialog);
		}
		[data-harness-component='page-header'] .account-menu-close {
			box-sizing: border-box;
			display: inline-flex;
			flex: none;
			align-items: center;
			justify-content: center;
			width: var(--hx-space-36);
			height: var(--hx-space-36);
			min-width: 0;
			min-height: 0;
			margin: 0;
			padding: 0;
			background: var(--hx-color-surface-card);
			border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			border-radius: var(--hx-radius-small);
			color: var(--hx-color-text-dialog);
			cursor: pointer;
		}
		[data-harness-component='page-header'] .account-menu-close svg {
			display: block;
			flex: none;
			width: var(--hx-space-16);
			height: var(--hx-space-16);
			color: var(--hx-color-text-dialog);
		}
	}
</style>
