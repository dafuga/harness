<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_pezllv737n -->
<script module lang="ts">
	export const example = { text: 'On Home' };
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-span class="on-home-chip" data-harness-component="on-home-chip">
	<hx-svg class="on-home-chip-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
		<hx-svg-path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" />
	</hx-svg>
	<hx-span class="on-home-chip-text">{text}</hx-span>
</hx-span>

<style>
	.on-home-chip {
		display: inline-flex;
		box-sizing: border-box;
		align-items: center;
		gap: 6px;
		height: 20px;
		margin: 0;
		padding: 0 8px;
		border: 0;
		border-radius: 10px;
		background: none;
		box-shadow: inset 0 0 0 1px var(--hx-color-border-strong);
		color: var(--hx-color-text-muted);
		font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
		font-size: 11.2px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
	}

	.on-home-chip-icon {
		box-sizing: border-box;
		width: 12px;
		height: 12px;
		flex: none;
		fill: none;
		stroke: currentColor;
		stroke-width: 2.2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
