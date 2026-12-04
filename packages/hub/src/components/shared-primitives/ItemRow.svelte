<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		title: 'Approve the Atlas release candidate',
		meta: 'Atlas · asked 40 min ago',
		status: 'Needs you'
	};
</script>

<script lang="ts">
	import StatusBadge from './StatusBadge.svelte';

	let { title, meta, status }: { title: string; meta: string; status: string } = $props();
</script>

<hx-div data-harness-component="item-row" class="item-row">
	<hx-div class="item-row-text">
		<hx-span class="item-row-title">{title}</hx-span>
		<hx-span class="item-row-meta">{meta}</hx-span>
	</hx-div>
	<hx-div class="item-row-status">
		<StatusBadge label={status} />
	</hx-div>
</hx-div>

<style>
	.item-row {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-12);
		height: 64px;
		padding: var(--hx-space-16);
	}

	.item-row-text {
		display: flex;
		flex: 1 1 auto;
		flex-direction: column;
		gap: var(--hx-space-4);
		height: 36px;
		min-width: 0;
	}

	.item-row-title,
	.item-row-meta {
		display: block;
		height: 16px;
		margin: 0;
		font-family: var(--hx-font-family-body);
		font-weight: var(--hx-style-weight-regular);
		line-height: 16px;
		white-space: nowrap;
	}

	.item-row-title {
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-compact);
	}

	.item-row-meta {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-2xs);
	}

	.item-row-status {
		display: flex;
		flex: none;
		align-items: center;
	}
</style>
