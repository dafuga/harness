<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Preview' };
</script>

<script lang="ts">
	let {
		label,
		onclick,
		pressed,
		disabled = false
	}: {
		label: string;
		onclick?: (event: MouseEvent) => void;
		pressed?: boolean;
		disabled?: boolean;
	} = $props();
</script>

<hx-button
	type="button"
	class="tab-button"
	data-harness-component="tab-button"
	{onclick}
	aria-pressed={pressed}
	{disabled}>{label}</hx-button
>

<style>
	.tab-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		height: 32px;
		min-width: 0;
		margin: 0;
		padding: 0 14px;
		border: none;
		border-radius: 0;
		background: none;
		box-shadow: none;
		color: var(--hx-color-chip-grey-text);
		font-family: inherit;
		font-size: 13px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}
</style>
