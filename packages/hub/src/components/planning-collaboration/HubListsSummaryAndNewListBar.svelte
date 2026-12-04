<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_vqljfbiwas -->
<script module lang="ts">
	export const example = {
		lists: 9,
		onHome: 4,
		itemsLeft: 55,
		newListLabel: 'New list',
		newListHref: '/lists/new'
	};
</script>

<script lang="ts">
	import NewListButton from '../shared-primitives/NewListButton.svelte';

	let {
		lists,
		onHome,
		itemsLeft,
		newListLabel,
		newListHref,
		onNewList
	}: {
		lists: number;
		onHome: number;
		itemsLeft: number;
		newListLabel: string;
		newListHref: string;
		onNewList: () => void;
	} = $props();
</script>

<hx-div class="lists-summary-bar" data-harness-component="hub-lists-summary-and-new-list-bar">
	<hx-span class="lists-summary" aria-live="polite"
		>{lists} lists · {onHome} on Home · {itemsLeft} items left</hx-span
	>
	<hx-div class="lists-new-link">
		<NewListButton label={newListLabel} href={newListHref} />
	</hx-div>
	<hx-button class="lists-new-button" type="button" onclick={onNewList}>
		<hx-svg class="lists-new-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
			<hx-svg-path d="M12 5v14M5 12h14" />
		</hx-svg>
		<hx-span class="lists-new-label">{newListLabel}</hx-span>
	</hx-button>
</hx-div>

<style>
	.lists-summary-bar {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		width: 100%;
	}

	.lists-summary {
		display: inline-block;
		min-width: 0;
		color: var(--hx-color-text-muted);
		/* The design's body stack, so Linux falls back to the same sans-serif as the design. */
		font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
		font-size: 13px;
		font-weight: 400;
		line-height: 1.2;
		white-space: nowrap;
	}

	.lists-new-link {
		display: inline-flex;
		flex: none;
	}

	.lists-new-button {
		display: none;
		box-sizing: border-box;
		align-items: center;
		justify-content: flex-start;
		flex: none;
		gap: 8px;
		width: 105px;
		height: 44px;
		margin: 0;
		min-width: 0;
		padding: 0 14px;
		border: 1px solid var(--hx-color-border-strong);
		border-radius: 10px;
		background: transparent;
		color: var(--hx-color-text);
		font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
		font-size: 14px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
	}

	.lists-new-icon {
		flex: none;
		width: 16px;
		height: 16px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
	}

	.lists-new-label {
		display: inline-block;
		white-space: nowrap;
	}

	@media (max-width: 600px) {
		.lists-summary-bar {
			padding: 0 16px;
		}

		.lists-new-link {
			display: none;
		}

		.lists-new-button {
			display: inline-flex;
		}
	}
</style>
