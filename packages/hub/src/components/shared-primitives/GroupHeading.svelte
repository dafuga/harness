<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_cxv3ykvckk -->
<script module lang="ts">
	export const example = { name: 'Work', count: '7 · 2 due now' };
</script>

<script lang="ts">
	let { name, count }: { name: string; count: string } = $props();
</script>

<hx-h2 class="group-heading" data-harness-component="group-heading">
	<hx-span class="group-heading-name">{name}</hx-span>
	<hx-span class="group-heading-count">{count}</hx-span>
</hx-h2>

<style>
	.group-heading {
		display: flex;
		align-items: center;
		gap: 7px;
		box-sizing: border-box;
		height: 40px;
		margin: 0;
		padding: 0 16px;
		background: var(--hx-color-surface);
		border-bottom: 1px solid var(--hx-color-surface-card-line);
		border-radius: 0;
		white-space: nowrap;
		font-size: 13px;
		font-weight: 400;
	}

	.group-heading-name {
		color: var(--hx-color-text);
		font-size: 13px;
		font-weight: 600;
	}

	.group-heading-count {
		color: var(--hx-color-text-muted);
		font-size: 12px;
		font-weight: 400;
	}
</style>
