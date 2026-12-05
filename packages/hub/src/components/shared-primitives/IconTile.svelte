<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_bsmd7hf65u -->
<script module lang="ts">
	export const example = {};
</script>

<script lang="ts">
	let {}: Record<string, never> = $props();
</script>

<hx-div data-harness-component="icon-tile" class="icon-tile">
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
</style>
