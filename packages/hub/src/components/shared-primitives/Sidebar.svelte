<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_hfjbd7lkr5 -->
<script module lang="ts">
	export { example, examples } from './Sidebar.examples';
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { SidebarItem, SidebarVariant } from './Sidebar.types';
	import DefaultIcon from './Sidebar.DefaultIcon.svelte';
	import HubMembersIcon from './Sidebar.HubMembersIcon.svelte';
	import VaultRequestReviewIcon from './Sidebar.VaultRequestReviewIcon.svelte';
	import VaultRequestsIcon from './Sidebar.VaultRequestsIcon.svelte';
	import BaseStyles from './Sidebar.BaseStyles.svelte';
	import VariantStyles from './Sidebar.VariantStyles.svelte';

	let {
		brand,
		items,
		settings,
		variant = 'default',
		children
	}: {
		brand: string;
		items: SidebarItem[];
		settings: SidebarItem | string;
		variant?: SidebarVariant;
		children?: Snippet;
	} = $props();

	/** The root classes for each variant; the variant's layout rules are keyed by these classes. */
	const rootClasses: Record<SidebarVariant, string> = {
		default: 'sidebar',
		'vault-requests': 'sidebar sidebar-vault',
		'vault-request-review-dialog': 'sidebar sidebar-review',
		'hub-members-page': 'sidebar sidebar-members',
		'private-browsers-page': 'sidebar sidebar-private',
		'private-browser-viewer-page': 'sidebar sidebar-private sidebar-viewer',
		'hub-browser-viewer-dialog': 'sidebar sidebar-private sidebar-hub-browser-viewer-dialog'
	};

	const settingsLink = $derived(
		typeof settings === 'string' ? { label: settings, href: '/settings' } : settings
	);
	const vault = $derived(variant === 'vault-requests');
	const review = $derived(variant === 'vault-request-review-dialog');
	const members = $derived(variant === 'hub-members-page');
</script>

{#snippet navLink(item: SidebarItem, index: number | undefined)}
	<hx-a
		class={item.active ? 'sidebar-item sidebar-item-current' : 'sidebar-item'}
		href={item.href}
		aria-current={item.active ? 'page' : undefined}
		onclick={item.onclick}
	>
		{#if vault}
			<VaultRequestsIcon {index} />
		{:else if review}
			<VaultRequestReviewIcon {index} />
		{:else if members}
			<HubMembersIcon {index} />
		{:else}
			<DefaultIcon {index} />
		{/if}
		<hx-span>{item.label}</hx-span>
		{#if item.count}
			<hx-span class="sidebar-count sidebar-count-{item.tone ?? 'primary'}">{item.count}</hx-span>
		{/if}
	</hx-a>
{/snippet}

<hx-aside class={rootClasses[variant] ?? rootClasses.default} data-harness-component="sidebar">
	<BaseStyles />
	<VariantStyles />
	<hx-div class="sidebar-brand">
		{#if vault}
			<hx-svg class="sidebar-logo" viewBox="0 0 10 10" aria-hidden="true"
				><hx-svg-circle cx="5" cy="5" r="5" /></hx-svg
			>
		{:else if review}
			<hx-svg class="sidebar-logo" viewBox="0 0 12 12" aria-hidden="true"
				><hx-svg-rect width="12" height="12" rx="4" /></hx-svg
			>
		{:else if members}
			<hx-svg class="sidebar-logo" viewBox="0 0 18 18" aria-hidden="true"
				><hx-svg-rect width="18" height="18" rx="5" /></hx-svg
			>
		{:else}
			<hx-svg class="sidebar-logo" viewBox="0 0 14 14" aria-hidden="true"
				><hx-svg-rect width="14" height="14" rx="4" /></hx-svg
			>
		{/if}
		<hx-span>{brand}</hx-span>
	</hx-div>

	<hx-nav class="sidebar-nav" aria-label="Primary">
		{#each items as item, index (index)}
			{@render navLink(item, index)}
		{/each}
	</hx-nav>

	<hx-div class="sidebar-foot">{@render navLink(settingsLink, undefined)}</hx-div>

	<hx-div class="sidebar-slot">{@render children?.()}</hx-div>
</hx-aside>
