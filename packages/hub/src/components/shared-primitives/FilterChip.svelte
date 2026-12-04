<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'All', count: '6' };
</script>

<script lang="ts">
	let { label, count }: { label: string; count: string } = $props();
</script>

<hx-button type="button" class="filter-chip" data-harness-component="filter-chip">
	<hx-span class="filter-chip-label">{label}</hx-span>
	<hx-span class="filter-chip-count">{count}</hx-span>
</hx-button>

<style>
	.filter-chip {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		box-sizing: border-box;
		height: 34px;
		margin: 0;
		padding: 0 10px 0 12px;
		border: 1px solid var(--hx-color-border-strong);
		border-radius: 999px;
		background: var(--hx-color-selected);
		color: var(--hx-color-text);
		font: inherit;
		font-size: 13px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}

	.filter-chip-label {
		display: inline-block;
		padding: 0;
		margin: 0;
		color: var(--hx-color-text);
		font-size: 13px;
		font-weight: 600;
		white-space: nowrap;
	}

	.filter-chip-count {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		height: 20px;
		padding: 0 6px;
		margin: 0;
		border-radius: 999px;
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary-ink);
		font-size: 12px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
	}
</style>
