<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_rfdhuyvwzs -->
<script module lang="ts">
	export const example = { label: 'Work' };
</script>

<script lang="ts">
	let { label, onclick }: { label: string; onclick?: () => void } = $props();
</script>

<hx-button
	class="area-option-button"
	data-harness-component="area-option-button"
	type="button"
	{onclick}>{label}</hx-button
>

<style>
	.area-option-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 207px;
		height: 40px;
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0 12px;
		border: 1px solid var(--hx-color-option-line);
		border-radius: 8px;
		background: var(--hx-color-option);
		color: var(--hx-color-chip-grey-text);
		font-family: inherit;
		font-size: 14px;
		font-weight: 500;
		letter-spacing: normal;
		line-height: normal;
		white-space: nowrap;
		cursor: pointer;
	}
</style>
