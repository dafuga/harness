<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_ocxvvkguun -->
<script module lang="ts">
	export const example = { label: 'Back' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button
	type="button"
	class="icon-only-button"
	aria-label={label}
	data-harness-component="icon-only-toolbar-button"
>
	<hx-svg class="icon-only-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
		<hx-svg-path d="M19 12H5M11 6l-6 6 6 6" />
	</hx-svg>
</hx-button>

<style>
	.icon-only-button {
		box-sizing: border-box;
		width: 34px;
		height: 34px;
		min-width: 0;
		margin: 0;
		padding: 0;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 8px;
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text);
		font: inherit;
		cursor: pointer;
	}

	.icon-only-glyph {
		width: 16px;
		height: 16px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
