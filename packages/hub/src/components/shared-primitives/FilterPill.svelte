<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_el4afmyuaq -->
<script module lang="ts">
	export const example = { label: 'All projects', count: '17', selected: true };
</script>

<script lang="ts">
	let {
		label,
		count,
		selected,
		onclick
	}: {
		label: string;
		count: string | number;
		selected: boolean;
		onclick?: (event: MouseEvent & { currentTarget: HTMLButtonElement }) => void;
	} = $props();
</script>

<hx-button
	type="button"
	class={selected ? 'filter-pill is-selected' : 'filter-pill'}
	aria-pressed={selected}
	{onclick}
	data-harness-component="filter-pill"
>
	{label}<hx-span class="filter-pill-count">{count}</hx-span>
</hx-button>

<style>
	.filter-pill {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		box-sizing: border-box;
		height: 32px;
		margin: 0;
		padding: 0 12px;
		border: 1px solid transparent;
		border-radius: var(--hx-radius-pill);
		background: transparent;
		color: var(--hx-color-text);
		font-family: inherit;
		font-size: 13px;
		font-weight: 600;
		line-height: 18px;
		white-space: nowrap;
		cursor: pointer;
	}

	.filter-pill.is-selected {
		background: var(--hx-color-primary-soft);
		border-color: var(--hx-color-primary-fill);
	}

	.filter-pill-count {
		color: var(--hx-color-text-muted);
		font-size: 13px;
		font-weight: 400;
		white-space: nowrap;
	}
</style>
