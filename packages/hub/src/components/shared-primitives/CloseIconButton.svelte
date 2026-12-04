<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_s4w3nhqgwb -->
<script module lang="ts">
	export const example = { label: 'Close' };
</script>

<script lang="ts">
	// The design draws no visible text; the accessible name of the control comes from the composing part.
	let { label }: { label: string } = $props();
</script>

<hx-button
	type="button"
	class="close-icon-button"
	aria-label={label}
	data-harness-component="close-icon-button"
>
	<hx-svg viewBox="0 0 14 14" width="16" height="16" aria-hidden="true" focusable="false">
		<hx-svg-path
			d="M3 3l8 8M11 3l-8 8"
			fill="none"
			stroke="currentColor"
			stroke-width="1.25"
			stroke-linecap="round"
		/>
	</hx-svg>
</hx-button>

<style>
	.close-icon-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 34px;
		min-width: 0;
		height: 34px;
		min-height: 0;
		margin: 0;
		padding: 0;
		color: var(--hx-color-text-muted);
		background: var(--hx-color-surface-card);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 8px;
		cursor: pointer;
	}
</style>
