<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_kzofdu7d7u -->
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
		<hx-button type="button" class="filter-dialog-close" aria-label={closeLabel}>
			<hx-svg class="filter-dialog-close-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"
				><hx-svg-path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.8"
				></hx-svg-path></hx-svg
			>
		</hx-button>
	</hx-div>
{/if}

<style>
	:global {
		[data-harness-component='page-header'].page-header[data-variant='filter-dialog'] {
			align-items: center;
			padding: var(--hx-space-20) var(--hx-space-24) var(--hx-space-14);
			border-top: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			border-bottom: 0;
			border-radius: var(--hx-radius-sheet) var(--hx-radius-sheet) 0 0;
			background: var(--hx-color-surface);
			color: var(--hx-color-text-dialog);
		}
		[data-harness-component='page-header'].page-header[data-variant='filter-dialog']
			.page-header-title {
			white-space: nowrap;
			margin: 0;
			font-size: var(--hx-type-size-lg);
			font-weight: calc((var(--hx-style-weight-semibold) + var(--hx-style-weight-bold)) / 2);
			line-height: normal;
			letter-spacing: normal;
		}
		[data-harness-component='page-header'].page-header[data-variant='filter-dialog']
			.filter-dialog-close {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			box-sizing: border-box;
			width: var(--hx-space-32);
			height: var(--hx-space-32);
			min-width: 0;
			margin: 0;
			padding: 0;
			border: 0;
			border-radius: var(--hx-radius-small);
			background: transparent;
			cursor: pointer;
		}
		[data-harness-component='page-header'].page-header[data-variant='filter-dialog']
			.filter-dialog-close-icon {
			display: block;
			width: var(--hx-space-16);
			height: var(--hx-space-16);
			color: var(--hx-color-text-muted);
		}
		@media (max-width: 600px) {
			[data-harness-component='page-header'].page-header[data-variant='filter-dialog'] {
				min-height: calc(var(--hx-space-44) + var(--hx-space-12));
				padding: 0 var(--hx-space-8) 0 var(--hx-space-20);
				border-top: 0;
				border-radius: 0;
			}
			[data-harness-component='page-header'].page-header[data-variant='filter-dialog']
				.page-header-title {
				font-size: calc(var(--hx-type-size-xl) * 1.1);
				font-weight: var(--hx-style-weight-bold);
				line-height: var(--hx-space-28);
			}
			[data-harness-component='page-header'].page-header[data-variant='filter-dialog']
				.filter-dialog-close {
				width: var(--hx-space-44);
				height: var(--hx-space-44);
				border-radius: var(--hx-radius-pill);
			}
			[data-harness-component='page-header'].page-header[data-variant='filter-dialog']
				.filter-dialog-close-icon {
				width: var(--hx-space-22);
				height: var(--hx-space-22);
			}
		}
	}
</style>
