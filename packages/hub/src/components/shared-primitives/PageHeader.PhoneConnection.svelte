<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_7niglkzals -->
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
		<hx-button type="button" class="phone-connection-close" aria-label={closeLabel}>
			<hx-svg
				class="phone-connection-close-icon"
				width="16"
				height="16"
				viewBox="0 0 16 16"
				fill="none"
				aria-hidden="true"
				focusable="false"
				><hx-svg-path
					d="M4 4l8 8M12 4l-8 8"
					stroke="currentColor"
					stroke-width="1.8"
					stroke-linecap="round"
				></hx-svg-path></hx-svg
			>
		</hx-button>
	</hx-div>
{/if}

<style>
	:global {
		[data-harness-component='page-header'].page-header[data-variant='phone-connection-dialog'] {
			align-items: center;
			padding: var(--hx-space-18) var(--hx-space-20) var(--hx-space-18) var(--hx-space-24);
			border-bottom: var(--hx-border-thin) solid var(--hx-color-option-line);
		}
		[data-harness-component='page-header'].page-header[data-variant='phone-connection-dialog']
			.page-header-title {
			white-space: nowrap;
			font-size: var(--hx-type-size-lg);
			font-weight: var(--hx-style-weight-bold);
			line-height: var(--hx-style-leading-snug);
			letter-spacing: -0.01em;
			color: var(--hx-color-text-dialog);
		}
		[data-harness-component='page-header'].page-header[data-variant='phone-connection-dialog']
			.phone-connection-close {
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
			border-radius: 0;
			background: transparent;
			cursor: pointer;
		}
		[data-harness-component='page-header'].page-header[data-variant='phone-connection-dialog']
			.phone-connection-close-icon {
			display: block;
			color: var(--hx-color-text-muted);
		}
	}
</style>
