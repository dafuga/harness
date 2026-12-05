<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_26mteqmzee -->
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
	import MenuLinkRow from './MenuLinkRow.svelte';

	let { rows }: { rows: { label: string; href: string; icon: string }[] } = $props();
</script>

<hx-ul class="menu-link-list" data-harness-component="menu-link-list">
	{#each rows as row, index (index)}
		<hx-li class="menu-link-list-item">
			<MenuLinkRow label={row.label} href={row.href} icon={row.icon} />
		</hx-li>
	{/each}
</hx-ul>

<style>
	.menu-link-list {
		display: flex;
		flex-direction: column;
		gap: 4px;
		box-sizing: border-box;
		width: 400px;
		margin: 0;
		padding: 16px;
		list-style: none;
	}

	.menu-link-list-item {
		display: block;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* The shared row sets regular weight and 1.3 line height; the design uses 500 and 21px. */
	.menu-link-list :global(.menu-link-row-label) {
		font-weight: 500;
		line-height: 21px;
	}
</style>
