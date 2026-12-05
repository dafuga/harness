<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_yzbpj2nxcl -->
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
		<hx-button type="button" class="game-settings-close" aria-label={closeLabel}>
			<hx-svg
				class="game-settings-close-icon"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				aria-hidden="true"
				focusable="false"><hx-svg-path d="M6 6l12 12M18 6L6 18"></hx-svg-path></hx-svg
			>
		</hx-button>
	</hx-div>
{/if}

<style>
	:global {
		[data-harness-component='page-header'].page-header[data-variant='game-settings-page'] {
			align-items: center;
			padding: var(--hx-space-16) var(--hx-space-20) var(--hx-space-16) var(--hx-space-24);
			border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			border-radius: 0;
			background: var(--hx-color-surface);
			color: var(--hx-color-text);
		}
		[data-harness-component='page-header'].page-header[data-variant='game-settings-page']
			.page-header-title {
			white-space: nowrap;
			margin: 0;
			font-size: var(--hx-type-size-lg);
			font-weight: var(--hx-style-weight-bold);
			line-height: var(--hx-style-leading-snug);
			letter-spacing: -0.01em;
			color: var(--hx-color-text);
		}
		[data-harness-component='page-header'].page-header[data-variant='game-settings-page']
			.game-settings-close {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			box-sizing: border-box;
			width: var(--hx-space-32);
			height: var(--hx-space-32);
			min-width: 0;
			margin: 0;
			padding: 0;
			border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			border-radius: var(--hx-radius-small);
			background: transparent;
			cursor: pointer;
		}
		[data-harness-component='page-header'].page-header[data-variant='game-settings-page']
			.game-settings-close-icon {
			display: block;
			width: 14px;
			height: 14px;
			color: var(--hx-color-chip-grey-text);
		}
	}
</style>
