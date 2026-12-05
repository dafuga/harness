<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_rewcox3qi5 -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import AddDesignButton from '../shared-primitives/AddDesignButton.svelte';
	import PageTitleHeading from '../shared-primitives/PageTitleHeading.svelte';
	import Sidebar from '../shared-primitives/Sidebar.svelte';
	import type { SidebarItem } from '../shared-primitives/Sidebar.types';

	let {
		items,
		settings,
		onNewDesign,
		creating = false,
		newDesignDisabled = false,
		children
	}: {
		items: SidebarItem[];
		settings: SidebarItem;
		onNewDesign: () => void;
		creating?: boolean;
		newDesignDisabled?: boolean;
		children: Snippet;
	} = $props();
</script>

<hx-div class="designs-shell" data-harness-component="hub-designs-page-shell">
	<hx-div class="designs-sidebar">
		<Sidebar brand="Harness Hub" {items} {settings} />
	</hx-div>
	<hx-div class="designs-panel">
		<hx-header class="designs-header">
			<hx-div class="designs-title"><PageTitleHeading label="Harness · Designs" /></hx-div>
			<AddDesignButton
				label="New design"
				onclick={onNewDesign}
				disabled={creating || newDesignDisabled}
			/>
		</hx-header>
		<hx-main class="designs-content">{@render children()}</hx-main>
	</hx-div>
</hx-div>

<style>
	.designs-shell {
		display: flex;
		min-height: 100dvh;
		background: var(--hx-color-background);
		color: var(--hx-color-text);
	}

	.designs-sidebar {
		display: flex;
	}

	.designs-sidebar :global([data-harness-component='sidebar']) {
		height: auto;
	}

	.designs-sidebar :global(.sidebar-slot:empty) {
		display: none;
	}

	/* The Designs artboard's rail: smaller labels and tighter rows than the shared default. */
	.designs-sidebar :global([data-harness-component='sidebar'].sidebar) {
		padding: 20px 12px;
	}

	.designs-sidebar :global([data-harness-component='sidebar'] .sidebar-brand) {
		gap: 10px;
		height: auto;
		padding: 4px 10px 20px;
		line-height: 1.4;
		font-size: 14px;
		font-weight: 700;
	}

	.designs-sidebar :global([data-harness-component='sidebar'] .sidebar-logo) {
		width: 10px;
		height: 10px;
	}

	.designs-sidebar :global([data-harness-component='sidebar'] .sidebar-nav) {
		gap: 2px;
		margin-top: 0;
	}

	.designs-sidebar :global([data-harness-component='sidebar'] .sidebar-item) {
		gap: 10px;
		height: 34px;
		padding: 0 10px;
		font-size: 13px;
		color: var(--hx-color-text-supporting);
	}

	.designs-sidebar :global([data-harness-component='sidebar'] .sidebar-icon) {
		color: var(--hx-color-text-muted);
	}

	.designs-sidebar :global([data-harness-component='sidebar'] .sidebar-knob) {
		stroke: currentColor;
	}

	.designs-panel {
		flex: 1;
		min-width: 0;
	}

	.designs-header {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		min-height: 64px;
		padding: 0 32px;
		border-bottom: 1px solid var(--hx-color-surface-card-line);
	}

	.designs-content {
		padding: 28px 32px;
	}

	@media (min-width: 641px) {
		.designs-header :global(.add-design-button) {
			width: auto;
			gap: 8px;
		}
	}

	@media (max-width: 767px) {
		.designs-sidebar {
			display: none;
		}
	}

	@media (max-width: 640px) {
		.designs-header {
			flex-wrap: wrap;
			gap: 12px;
			padding: 16px;
		}

		.designs-title {
			flex-basis: 100%;
		}

		.designs-title :global(h1) {
			width: auto;
			height: auto;
			font-size: 22px;
			line-height: 28px;
			white-space: normal;
			overflow-wrap: anywhere;
		}

		.designs-content {
			padding: 16px;
		}
	}
</style>
