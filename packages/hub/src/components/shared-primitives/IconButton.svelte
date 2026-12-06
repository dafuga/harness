<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- prettier-ignore -->
<script module lang="ts">
	export const example = { label: 'Back' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button
	data-harness-component="icon-button"
	class="icon-button"
	type="button"
	aria-label={label}
>
	<hx-svg class="icon-button-icon" viewBox="0 0 24 24" aria-hidden="true">
		<hx-svg-path d="M19 12H5M11 6l-6 6 6 6"></hx-svg-path>
	</hx-svg>
</hx-button>

<style>
	.icon-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0;
		background: var(--hx-color-surface-card);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-small);
		color: var(--hx-color-text-dialog);
		cursor: pointer;
	}

	.icon-button-icon {
		display: block;
		flex: none;
		width: 16px;
		height: 16px;
		color: var(--hx-color-text-dialog);
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
