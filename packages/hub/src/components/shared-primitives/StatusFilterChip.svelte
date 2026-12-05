<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_evjfhc5pmo -->
<script module lang="ts">
	export const example = { label: 'All', count: '5' };
</script>

<script lang="ts">
	let { label, count }: { label: string; count: string } = $props();
</script>

<hx-button class="status-filter-chip" aria-label={label}>
	<hx-span class="status-filter-chip-label">{label}</hx-span>
	<hx-span class="status-filter-chip-count">{count}</hx-span>
</hx-button>

<style>
	.status-filter-chip {
		display: inline-flex;
		align-items: center;
		gap: 9px;
		box-sizing: border-box;
		height: 30px;
		min-width: 0;
		margin: 0;
		padding: 0 12px;
		border: 1px solid var(--hx-color-text);
		border-radius: 999px;
		background: var(--hx-color-text);
		color: var(--panel);
		font-family: var(--hx-font-family-body);
		font-size: 13px;
		font-synthesis: none;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
	}

	.status-filter-chip-label,
	.status-filter-chip-count {
		color: var(--panel);
		font-family: var(--hx-font-family-body);
		font-synthesis: none;
		font-size: 13px;
		font-weight: 600;
		white-space: nowrap;
	}
</style>
