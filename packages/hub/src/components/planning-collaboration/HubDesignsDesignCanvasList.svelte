<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_tadyh2ufji -->
<script module lang="ts">
	import type { HubDesignsDesignCanvasListProps } from './HubDesignsDesignCanvasList.types';
	import { example as list } from '../shared-primitives/ItemList.svelte';

	export const example: HubDesignsDesignCanvasListProps = {
		items: [
			...list.items,
			{
				id: 'hub-needs-you',
				title: 'Hub needs you page',
				artboardCount: 2,
				status: { text: 'approved 3 Dec', tone: 'success' }
			},
			{
				id: 'model-picker',
				title: 'Model picker dialog',
				artboardCount: 2,
				status: { text: 'redraw requested', tone: 'error' }
			},
			{
				id: 'project-gate',
				title: 'Project gate page',
				artboardCount: 2,
				status: { text: 'waiting for review', tone: 'warning' }
			},
			{
				id: 'hub-settings',
				title: 'Hub settings home',
				artboardCount: 2,
				status: { text: 'approved 3 Dec', tone: 'success' }
			}
		]
	};
</script>

<script lang="ts">
	import ItemList from '../shared-primitives/ItemList.svelte';

	let { items, onSelect }: HubDesignsDesignCanvasListProps = $props();
</script>

<hx-div class="design-canvas-list" data-harness-component="design-canvas-list">
	<ItemList {items} {onSelect} />
</hx-div>

<style>
	.design-canvas-list {
		box-sizing: border-box;
		width: 100%;
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 12px;
		background: var(--hx-color-surface);
		overflow: hidden;
	}
</style>
