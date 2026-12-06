<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_bsmd7hf65u -->
<script module lang="ts">
	import type { Snippet } from 'svelte';

	export const example = {};

	export const examples: { VaultSettingsPage: { variant: 'raised' } } = {
		VaultSettingsPage: { variant: 'raised' }
	};
</script>

<script lang="ts">
	let { variant, icon }: { variant?: 'raised'; icon?: Snippet } = $props();
</script>

{#snippet laptopGlyph()}
	<hx-svg class="icon-tile-icon" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
		<hx-svg-rect
			x="3"
			y="4"
			width="18"
			height="12"
			rx="2"
			fill="none"
			stroke="currentColor"
			stroke-width="1.8"
		/>
		<hx-svg-path
			d="M8 20h8M12 16v4"
			fill="none"
			stroke="currentColor"
			stroke-width="1.8"
			stroke-linecap="round"
		/>
	</hx-svg>
{/snippet}

<hx-div data-harness-component="icon-tile" class="icon-tile" data-variant={variant}>
	{#if icon}
		{@render icon()}
	{:else if variant === 'raised'}
		{@render laptopGlyph()}
	{:else}
		<hx-svg
			class="icon-tile-icon"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
		>
			<hx-svg-rect x="3" y="4" width="18" height="16" rx="2" />
			<hx-svg-path d="M3 14l5-4 4 3 3-2 6 5" />
		</hx-svg>
	{/if}
</hx-div>

<style>
	.icon-tile {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 32px;
		height: 32px;
		margin: 0;
		padding: 0;
		background: var(--hx-color-background);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 8px;
	}

	.icon-tile-icon {
		display: block;
		width: 16px;
		height: 16px;
		margin: 0;
		padding: 0;
		color: var(--hx-color-text-muted);
	}

	.icon-tile[data-variant='raised'] {
		width: 44px;
		height: 44px;
		background: var(--hx-color-surface-raised);
		border: 1px solid var(--hx-color-border);
		border-radius: 6px;
	}

	.icon-tile[data-variant='raised'] .icon-tile-icon {
		width: 24px;
		height: 24px;
		color: var(--hx-color-text-supporting);
	}
</style>
