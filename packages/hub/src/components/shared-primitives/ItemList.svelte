<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_5hjedzjx5w -->
<script module lang="ts">
	import type { ItemListProps } from './ItemList.types';
	import { example as row } from './CanvasListRow.svelte';

	export const example: ItemListProps = {
		items: [
			row.item,
			{
				id: 'vault-requests',
				title: 'Vault requests page',
				artboardCount: 2,
				status: { text: 'approved 3 Dec', tone: 'success' }
			}
		]
	};
</script>

<script lang="ts">
	import CanvasListRow from './CanvasListRow.svelte';

	let { items, onSelect }: ItemListProps = $props();
</script>

<hx-ul class="item-list" aria-label="Design canvases" data-harness-component="item-list">
	{#each items as item (item.id)}
		<hx-li class="item"><CanvasListRow {item} {onSelect} /></hx-li>
	{/each}
</hx-ul>

<style>
	.item-list {
		box-sizing: border-box;
		width: 100%;
		margin: 0;
		padding: 0;
		list-style: none;
		background: var(--hx-color-surface);
	}

	.item {
		display: block;
	}

	.item + .item {
		border-top: 1px solid var(--hx-color-surface-card-line);
	}
</style>
