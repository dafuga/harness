<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		tabs: [
			{ label: 'Preview', selected: false },
			{ label: 'Checkpoints', selected: false },
			{ label: 'Mechanics', selected: true }
		]
	};
</script>

<script lang="ts">
	import TabButton from '../shared-primitives/TabButton.svelte';

	let {
		tabs,
		onselect
	}: {
		tabs: { label: string; selected: boolean; disabled?: boolean }[];
		onselect?: (label: string) => void;
	} = $props();

	const select = (tab: { label: string; disabled?: boolean }) => {
		if (tab.disabled) return;
		onselect?.(tab.label);
	};
</script>

<hx-div
	class="sections"
	role="group"
	aria-label="Game sections"
	data-harness-component="game-mechanics-game-section-navigation"
>
	{#each tabs as tab (tab.label)}
		<hx-div class="tab" class:is-selected={tab.selected}>
			<TabButton
				label={tab.label}
				pressed={tab.selected}
				disabled={tab.disabled ?? false}
				onclick={() => select(tab)}
			/>
		</hx-div>
	{/each}
</hx-div>

<style>
	.sections {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 4px;
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 10px;
		background: var(--hx-color-surface);
	}

	.tab {
		display: flex;
	}

	.tab :global(.tab-button) {
		height: 30px;
		border-radius: 7px;
	}

	.tab.is-selected :global(.tab-button) {
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text);
	}

	@media (max-width: 600px) {
		.sections {
			margin: 0 auto;
			width: fit-content;
			max-width: 100%;
		}

		.tab {
			flex: 0 0 102px;
		}

		.tab :global(.tab-button) {
			width: 100%;
			height: 44px;
			font-size: 14px;
			font-weight: 500;
			padding: 0;
			border: 1px solid transparent;
		}

		.tab.is-selected :global(.tab-button) {
			border-color: var(--hx-color-border-strong);
			font-weight: 700;
			color: var(--hx-color-text);
		}
	}
</style>
