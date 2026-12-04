<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		rows: [
			{ label: 'Projects', href: '#projects' },
			{ label: 'Devices', caption: '3 paired', href: '#devices' },
			{ label: 'Vault', caption: '2 requests waiting', href: '#vault' },
			{ label: 'Needs you inbox', href: '#needs-you' },
			{ label: 'Plans and schedule', href: '#plans' },
			{ label: 'Agent settings', href: '#agent-settings' },
			{ label: 'Design options', caption: '3 designs' },
			{ label: 'Download apps', href: '#download-apps' }
		]
	};
</script>

<script lang="ts">
	import DestinationsMenu from '../shared-primitives/DestinationsMenu.svelte';

	let {
		rows
	}: {
		rows: { label: string; caption?: string; href?: string }[];
	} = $props();
</script>

<hx-div
	data-harness-component="hub-settings-home-settings-destinations-list"
	class="settings-destinations-list"
>
	<DestinationsMenu {rows} />
</hx-div>

<style>
	.settings-destinations-list {
		box-sizing: border-box;
		display: block;
		width: 696px;
		max-width: 100%;
		margin: 0;
		padding: 0;
	}

	/* The design draws the rows without a caption on the box's own fill, so their shared row background is cleared. */
	.settings-destinations-list :global(.destinations-menu-item-short > .destination-row) {
		background: transparent;
	}

	/* Phone: the artboard gives the list 17px side gutters, rows of 56px (short) and 63px (with a caption), and 15px text inset. */
	@media (max-width: 600px) {
		.settings-destinations-list {
			width: 100%;
			padding: 0 17px;
		}

		.settings-destinations-list :global(.destinations-menu) {
			width: 100%;
		}

		.settings-destinations-list :global(.destinations-menu-item > .destination-row),
		.settings-destinations-list :global(.destinations-menu-item > .destinations-menu-plain) {
			padding: 14px 15px;
		}

		.settings-destinations-list :global(.destinations-menu-item-short > .destination-row) {
			height: 56px;
		}

		.settings-destinations-list
			:global(.destinations-menu-item:not(.destinations-menu-item-short) > .destination-row),
		.settings-destinations-list :global(.destinations-menu-item > .destinations-menu-plain) {
			height: 63px;
		}
	}
</style>
