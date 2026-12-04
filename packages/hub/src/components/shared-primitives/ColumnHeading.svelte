<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_s63fspesip -->
<script module lang="ts">
	export const example = { label: 'Needs you', count: '3' };
</script>

<script lang="ts">
	let { label, count }: { label: string; count: string } = $props();
</script>

<hx-div class="column-heading" data-harness-component="column-heading">
	<hx-span class="column-heading-label">{label}</hx-span>
	<hx-span class="column-heading-count">{count}</hx-span>
</hx-div>

<style>
	.column-heading {
		display: flex;
		align-items: flex-start;
		gap: 6px;
		box-sizing: border-box;
		width: 192px;
		height: 24px;
		margin: 0;
		padding: 0 0 0 12px;
		border: 0;
		border-radius: 0;
		background: none;
	}

	.column-heading-label {
		margin: 0;
		padding: 0;
		font-size: 13px;
		font-weight: 600;
		line-height: 22px;
		white-space: nowrap;
		color: var(--hx-color-text);
	}

	.column-heading-count {
		margin: 0;
		padding: 0;
		font-size: var(--hx-type-size-xs);
		font-weight: 400;
		line-height: 22px;
		white-space: nowrap;
		color: var(--hx-color-text-muted);
	}
</style>
