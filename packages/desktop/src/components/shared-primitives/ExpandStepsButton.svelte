<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { action: 'Show', count: 6, noun: 'steps', expanded: false };
</script>

<script lang="ts">
	let {
		action,
		count,
		noun,
		expanded,
		onclick
	}: {
		action: string;
		count: number | string;
		noun: string;
		expanded: boolean;
		onclick?: (event: MouseEvent) => void;
	} = $props();
</script>

<hx-button
	type="button"
	class="expand-steps-button"
	data-harness-component="expand-steps-button"
	aria-expanded={expanded}
	{onclick}
>
	<hx-svg class="expand-steps-button-icon" viewBox="0 0 16 16" aria-hidden="true">
		<hx-svg-path d="M3.5 6 8 10.5 12.5 6" />
	</hx-svg>
	<hx-span>{action} {count} {noun}</hx-span>
</hx-button>

<style>
	.expand-steps-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-width: 118px;
		width: auto;
		height: 28px;
		margin: 0;
		padding: 0 10px;
		border: 1px solid var(--hx-color-border);
		border-radius: 8px;
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		font-family: inherit;
		font-size: 12px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}

	.expand-steps-button-icon {
		flex: none;
		width: 12px;
		height: 12px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
	}
</style>
