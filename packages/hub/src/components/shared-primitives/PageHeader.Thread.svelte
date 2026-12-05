<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_eyiij7ee6c -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import CloseIconButton from './CloseIconButton.svelte';

	let {
		actions,
		closeLabel,
		onClose
	}: { actions?: Snippet; closeLabel?: string; onClose?: () => void } = $props();
</script>

{#if actions}
	<hx-div class="page-header-actions">
		{@render actions()}
	</hx-div>
{:else if closeLabel}
	<hx-div class="page-header-actions thread-page-close">
		<CloseIconButton label={closeLabel} onclick={onClose} />
	</hx-div>
{/if}

<style>
	:global {
		[data-harness-component='page-header'].page-header[data-variant='thread-page'] {
			align-items: flex-start;
			padding: var(--hx-space-16) var(--hx-space-20);
			border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			background: var(--hx-color-background);
			color: var(--hx-color-text);
		}
		[data-harness-component='page-header'].page-header[data-variant='thread-page']
			.page-header-title {
			font-size: var(--hx-type-size-base);
			font-weight: var(--hx-style-weight-bold);
			line-height: 1.3;
			letter-spacing: var(--hx-style-tracking-normal);
			white-space: nowrap;
			color: var(--hx-color-text);
		}
		[data-harness-component='page-header'].page-header[data-variant='thread-page']
			.page-header-subtitle {
			margin-top: var(--hx-space-4);
			font-size: var(--hx-type-size-xs);
			font-weight: var(--hx-style-weight-regular);
			line-height: var(--hx-style-leading-snug);
			letter-spacing: var(--hx-style-tracking-normal);
			white-space: nowrap;
			color: var(--hx-color-text-muted);
		}
		.page-header[data-variant='thread-page'] .thread-page-close .close-icon-button {
			box-sizing: border-box;
			width: var(--hx-space-32);
			height: var(--hx-space-32);
			min-width: 0;
			min-height: 0;
			margin: 0;
			padding: 0;
			font-size: var(--hx-type-size-lg);
			font-weight: var(--hx-style-weight-regular);
			line-height: var(--hx-space-18);
			letter-spacing: var(--hx-style-tracking-normal);
			color: var(--hx-color-chip-grey-text);
			background: var(--hx-color-surface);
			border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			border-radius: var(--hx-radius-small);
		}
		@media (max-width: 600px) {
			[data-harness-component='page-header'].page-header[data-variant='thread-page']
				.page-header-title {
				font-size: var(--hx-type-size-lg);
				line-height: var(--hx-space-24);
			}
			[data-harness-component='page-header'].page-header[data-variant='thread-page']
				.page-header-subtitle {
				font-size: var(--hx-type-size-compact);
				line-height: var(--hx-space-18);
			}
			.page-header[data-variant='thread-page'] .thread-page-close .close-icon-button {
				width: var(--hx-space-44);
				height: var(--hx-space-44);
				border-radius: var(--hx-radius-large);
			}
		}
	}
</style>
