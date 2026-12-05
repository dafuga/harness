<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		rows: [
			{
				label: 'Projects',
				href: '#projects',
				icon: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'
			},
			{
				label: 'Devices',
				href: '#devices',
				icon: 'M5 4h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 20h8M12 16v4'
			},
			{
				label: 'Settings',
				href: '#settings',
				icon: 'M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1'
			},
			{
				label: 'Download',
				href: '#download',
				icon: 'M12 4v11M7 10l5 5 5-5M5 20h14'
			}
		]
	};
</script>

<script lang="ts">
	import MenuLinkList from '../shared-primitives/MenuLinkList.svelte';

	let { rows }: { rows: { label: string; href: string; icon: string }[] } = $props();
</script>

<hx-section
	class="account-nav"
	data-harness-component="hub-account-menu-dialog-account-navigation-list"
>
	<MenuLinkList {rows} />
</hx-section>

<style>
	/* Phone artboard (<= 600px): full-width list of 52px beige rows, 20px dark icons, no tile or chevron. */
	@media (max-width: 600px) {
		.account-nav {
			box-sizing: border-box;
			width: 100%;
			padding: 0 16px;
		}

		.account-nav :global(.menu-link-list) {
			width: 100%;
			padding: 0;
			gap: 8px;
		}

		.account-nav :global(.menu-link-row) {
			height: 52px;
			padding: 0 14px;
			gap: 12px;
			border-radius: 12px;
			background: var(--hx-color-background);
		}

		.account-nav :global(.menu-link-row-tile) {
			flex: 0 0 20px;
			width: 20px;
			height: 20px;
			border-radius: 0;
			background: transparent;
		}

		.account-nav :global(.menu-link-row-icon) {
			width: 20px;
			height: 20px;
			color: var(--hx-color-text-supporting);
		}

		.account-nav :global(.menu-link-row-chevron) {
			display: none;
		}

		.account-nav :global(.menu-link-list) :global(.menu-link-row-label) {
			font-weight: 600;
			line-height: normal;
		}
	}
</style>
