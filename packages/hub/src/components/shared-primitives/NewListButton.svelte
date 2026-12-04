<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_uv5hxyxdrw -->
<script module lang="ts">
	export const example = { label: 'New list', href: '/lists/new' };
</script>

<script lang="ts">
	let { label, href }: { label: string; href: string } = $props();
</script>

<hx-a class="new-list-button" {href} data-harness-component="new-list-button">
	<hx-svg class="new-list-button-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
		<hx-svg-path d="M12 5v14M5 12h14" />
	</hx-svg>
	<hx-span class="new-list-button-label">{label}</hx-span>
</hx-a>

<style>
	.new-list-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: flex-start;
		gap: 8px;
		width: 105px;
		height: 44px;
		padding: 0 14px;
		border: 1px solid var(--hx-color-border-strong);
		border-radius: 10px;
		background: transparent;
		color: var(--hx-color-text);
		/* The design's body stack, so Linux falls back to the same sans-serif as the design. */
		font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
		font-size: 14px;
		font-weight: 600;
		line-height: 1;
		text-decoration: none;
		white-space: nowrap;
	}

	.new-list-button-icon {
		flex: none;
		width: 16px;
		height: 16px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
	}

	.new-list-button-label {
		display: inline-block;
		white-space: nowrap;
	}
</style>
