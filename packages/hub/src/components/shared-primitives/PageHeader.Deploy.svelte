<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_3isowayfg5 -->
<script lang="ts">
	let { overline }: { overline?: string } = $props();
</script>

{#if overline}
	<hx-span class="page-header-overline">
		<hx-svg
			class="page-header-overline-icon"
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
		>
			<hx-svg-path d="M8 2.5v7.5M4.8 6.8 8 10l3.2-3.2"></hx-svg-path>
			<hx-svg-path d="M3 11.5v1.5h10v-1.5"></hx-svg-path>
		</hx-svg>
		{overline}
	</hx-span>
{/if}

<style>
	.page-header-overline {
		display: flex;
		align-items: center;
		gap: var(--hx-space-8);
		margin-bottom: var(--hx-space-8);
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-semibold);
		line-height: 1.45;
		letter-spacing: var(--hx-style-tracking-normal);
		white-space: nowrap;
		color: var(--hx-color-chip-grey-text);
	}
	.page-header-overline-icon {
		width: var(--hx-space-16);
		height: var(--hx-space-16);
		color: var(--hx-gold);
	}
	:global {
		[data-harness-component='page-header'].page-header[data-variant='deploy-dialog'] {
			padding: var(--hx-space-18) var(--hx-space-24);
			border-bottom: var(--hx-border-thin) solid var(--hx-color-option-line);
		}
		[data-harness-component='page-header'].page-header[data-variant='deploy-dialog']
			.page-header-title {
			font-size: var(--hx-type-size-xl);
			font-weight: var(--hx-style-weight-semibold);
			line-height: 1.3;
			letter-spacing: var(--hx-style-tracking-normal);
			color: var(--hx-color-text-dialog);
		}
		@media (max-width: 600px) {
			[data-harness-component='page-header'].page-header[data-variant='deploy-dialog'] {
				padding: var(--hx-space-16) var(--hx-space-20);
			}
		}
	}
</style>
