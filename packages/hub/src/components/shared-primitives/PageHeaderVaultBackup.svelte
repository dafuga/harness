<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_vbdph7k2qm -->
<script lang="ts">
	import type { Snippet } from 'svelte';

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
	<hx-div class="page-header-actions">
		<hx-button type="button" class="vault-backup-close" aria-label={closeLabel} onclick={onClose}>
			<hx-svg
				class="vault-backup-close-icon"
				width="18"
				height="18"
				viewBox="0 0 24 24"
				fill="none"
				aria-hidden="true"
				focusable="false"
			>
				<hx-svg-path
					d="M6 6l12 12M18 6L6 18"
					stroke="currentColor"
					stroke-width="1.75"
					stroke-linecap="round"
					stroke-linejoin="round"
				></hx-svg-path>
			</hx-svg>
		</hx-button>
	</hx-div>
{/if}

<style>
	:global {
		[data-harness-component='page-header'].page-header[data-variant='vault-backup-dialog'] {
			align-items: flex-start;
			gap: var(--hx-space-16);
			padding: var(--hx-space-24) var(--hx-space-24) 0;
			border-bottom: 0;
			background: var(--hx-color-surface-card);
			color: var(--hx-color-text-dialog);
		}
		[data-harness-component='page-header'].page-header[data-variant='vault-backup-dialog']
			.page-header-title {
			margin: 0;
			font-size: var(--hx-type-size-xl);
			font-weight: var(--hx-style-weight-semibold);
			line-height: var(--hx-style-leading-tight);
			color: var(--hx-color-text-dialog);
		}
		[data-harness-component='page-header'].page-header[data-variant='vault-backup-dialog']
			.page-header-subtitle {
			margin: var(--hx-space-6) 0 0;
			font-size: var(--hx-type-size-sm);
			line-height: var(--hx-style-leading-normal);
			color: var(--hx-color-text-muted);
		}
		[data-harness-component='page-header'].page-header[data-variant='vault-backup-dialog']
			.vault-backup-close {
			display: inline-flex;
			flex: none;
			align-items: center;
			justify-content: center;
			box-sizing: border-box;
			width: var(--hx-space-44);
			height: var(--hx-space-44);
			min-width: 0;
			min-height: 0;
			margin: 0;
			padding: 0;
			border: 0;
			border-radius: var(--hx-radius-small);
			background: transparent;
			color: var(--hx-color-text-muted);
			cursor: pointer;
		}
		[data-harness-component='page-header'].page-header[data-variant='vault-backup-dialog']
			.vault-backup-close-icon {
			display: block;
			flex: none;
			width: var(--hx-space-18);
			height: var(--hx-space-18);
			color: var(--hx-color-text-muted);
		}
		@media (max-width: 600px) {
			[data-harness-component='page-header'].page-header[data-variant='vault-backup-dialog'] {
				gap: var(--hx-space-12);
				padding: var(--hx-space-16) var(--hx-space-12) 0 var(--hx-space-20);
			}
			[data-harness-component='page-header'].page-header[data-variant='vault-backup-dialog']
				.page-header-subtitle {
				margin-top: var(--hx-space-6);
			}
		}
	}
</style>
