<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_o3hoaseek5 -->
<script module lang="ts">
	export const example = {
		tabs: [
			{ label: 'All', selected: true },
			{ label: 'Active', selected: false }
		]
	};
</script>

<script lang="ts">
	import TabSwitcher from '../shared-primitives/TabSwitcher.svelte';

	let {
		tabs
	}: {
		tabs: Array<{ label: string; selected: boolean }>;
	} = $props();
</script>

<hx-div class="project-tabs" data-harness-component="hub-tracker-overview-project-tabs">
	<TabSwitcher {tabs} />
</hx-div>

<style>
	.project-tabs {
		display: inline-flex;
		max-width: 100%;
	}

	@media (max-width: 600px) {
		.project-tabs {
			display: flex;
			box-sizing: border-box;
			width: 100%;
			padding: 0 var(--hx-space-16);
		}

		.project-tabs :global(.tab-switcher) {
			width: 100%;
			height: auto;
			gap: var(--hx-space-4);
			padding: var(--hx-space-4);
			border-radius: var(--hx-radius-sheet);
		}

		.project-tabs :global(.tab) {
			flex: 1 1 0;
			height: var(--hx-space-44);
			font-size: var(--hx-type-size-md);
			font-weight: var(--hx-style-weight-semibold);
		}
	}
</style>
