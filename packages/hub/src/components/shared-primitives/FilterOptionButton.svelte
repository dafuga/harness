<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'All', count: 6 };
</script>

<script lang="ts">
	import CountBadge from './CountBadge.svelte';

	let { label, count }: { label: string; count: number } = $props();
</script>

<hx-button class="filter-option-button" type="button" data-harness-component="filter-option-button">
	<hx-span class="filter-option-button__label">{label}</hx-span>
	<hx-span class="filter-option-button__count">
		<CountBadge {count} />
	</hx-span>
</hx-button>

<style>
	.filter-option-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		gap: var(--hx-space-7);
		width: auto;
		height: 32px;
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0 var(--hx-space-14);
		border: 1px solid var(--hx-color-primary-line-strong);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-primary-tint);
		color: var(--hx-color-primary-ink);
		font-family: inherit;
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-semibold);
		letter-spacing: normal;
		line-height: normal;
		white-space: nowrap;
		cursor: pointer;
	}

	.filter-option-button__label {
		white-space: nowrap;
	}

	.filter-option-button__count {
		display: inline-flex;
		align-items: center;
		min-width: 11px;
	}
</style>
