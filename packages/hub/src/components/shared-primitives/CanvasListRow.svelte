<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_ec5rmvruvl -->
<script module lang="ts">
	import type { CanvasListRowProps } from './CanvasListRow.types';

	export const example: CanvasListRowProps = {
		item: {
			id: 'tracker-inbox',
			title: 'Tracker inbox page',
			artboardCount: 2,
			status: { text: 'waiting for review', tone: 'warning' }
		}
	};
</script>

<script lang="ts">
	import IconTile from './IconTile.svelte';
	import StatusBadge from './StatusBadge.svelte';

	let { item, onSelect }: CanvasListRowProps = $props();
	const artboardLabel = $derived(
		`${item.artboardCount} ${item.artboardCount === 1 ? 'artboard' : 'artboards'}`
	);
</script>

<hx-button
	type="button"
	class="canvas-row"
	data-harness-component="canvas-list-row"
	onclick={() => onSelect?.(item.id)}
>
	<hx-span class="canvas-title">
		<hx-span class="canvas-icon" aria-hidden="true"><IconTile /></hx-span>
		{item.title}
	</hx-span>
	<hx-span class="canvas-count">{artboardLabel}</hx-span>
	<hx-span class="canvas-status"
		>{#if item.status}<StatusBadge {...item.status} />{/if}</hx-span
	>
	<hx-svg
		class="canvas-chevron"
		viewBox="0 0 16 16"
		fill="none"
		stroke="currentColor"
		stroke-width="2"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		<hx-svg-path d="m6 3 5 5-5 5" />
	</hx-svg>
</hx-button>

<style>
	.canvas-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 140px 200px;
		align-items: center;
		gap: 16px;
		box-sizing: border-box;
		width: 100%;
		min-width: 0;
		min-height: 72px;
		margin: 0;
		padding: 0 20px;
		border: 0;
		border-radius: 0;
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	.canvas-row:focus-visible {
		outline: 2px solid var(--hx-color-primary);
		outline-offset: -2px;
	}

	.canvas-title {
		display: flex;
		align-items: center;
		gap: 12px;
		min-width: 0;
		font-size: 14px;
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.canvas-icon {
		display: flex;
		flex: none;
	}

	.canvas-count {
		color: var(--hx-color-text-muted);
		font-size: 13px;
		white-space: nowrap;
	}

	.canvas-status {
		display: flex;
		justify-self: start;
	}

	.canvas-chevron {
		display: none;
	}

	@media (max-width: 640px) {
		.canvas-row {
			grid-template-columns: max-content minmax(0, 1fr) 16px;
			grid-template-areas: 'title title chevron' 'count status chevron';
			column-gap: 12px;
			row-gap: 6px;
			align-content: center;
			min-height: 82px;
			padding: 12px 16px;
		}

		.canvas-title {
			grid-area: title;
			font-size: 16px;
			font-weight: 700;
		}

		.canvas-icon {
			display: none;
		}

		.canvas-count {
			grid-area: count;
		}

		.canvas-status {
			grid-area: status;
		}

		.canvas-chevron {
			display: block;
			grid-area: chevron;
			width: 14px;
			height: 14px;
			color: var(--hx-color-text-muted);
		}
	}
</style>
