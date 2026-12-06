<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_hfjbd7lkr5 -->
<script module lang="ts">
	import { example, examples as baseExamples } from './Sidebar.examples';
	export { example };

	/** The HubRemindersPage design: a 220x960 rail with 45px rows and the Settings footer pinned at the bottom. */
	export const examples = {
		...baseExamples,
		HubRemindersPage: {
			brand: 'Harness Hub',
			items: [
				{ label: 'Home', href: '/' },
				{ label: 'Tasks', href: '/tracker-overview', count: '3', tone: 'error' as const },
				{
					label: 'Reminders',
					href: '/tracker-overview',
					count: '2',
					tone: 'primary' as const,
					active: true
				},
				{ label: 'Agents', href: '/devices' },
				{ label: 'Projects', href: '/projects' },
				{ label: 'Scheduled', href: '/tracker-overview' },
				{ label: 'Plans', href: '/projects' }
			],
			settings: { label: 'Settings', href: '/settings' },
			variant: 'full-height-rail' as const
		}
	};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { SidebarItem, SidebarVariant } from './Sidebar.types';
	import DefaultIcon from './Sidebar.DefaultIcon.svelte';
	import HubMembersIcon from './Sidebar.HubMembersIcon.svelte';
	import VaultRequestReviewIcon from './Sidebar.VaultRequestReviewIcon.svelte';
	import VaultRequestsIcon from './Sidebar.VaultRequestsIcon.svelte';
	import '../../lib/styles/sidebar-base.css';
	import '../../lib/styles/sidebar-variants.css';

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
		variant?: SidebarVariant | 'full-height-rail';
		children?: Snippet;
	} = $props();

	/** The root classes for each variant; the variant's layout rules are keyed by these classes. */
	const rootClasses: Record<SidebarVariant | 'full-height-rail', string> = {
		default: 'sidebar',
		'vault-requests': 'sidebar sidebar-vault',
		'vault-request-review-dialog': 'sidebar sidebar-review',
		'hub-members-page': 'sidebar sidebar-members',
		'private-browsers-page': 'sidebar sidebar-private',
		'private-browser-viewer-page': 'sidebar sidebar-private sidebar-viewer',
		'hub-browser-viewer-dialog': 'sidebar sidebar-private sidebar-hub-browser-viewer-dialog',
		'full-height-rail': 'sidebar sidebar-rail'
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

<style>
	/* The full-height-rail variant: a 220x960 rail with 45px rows, 3px gaps and 18px count pills.
	   Selectors name two classes so they outrank the base rules in sidebar-base.css. Under 600px the
	   rail steps aside and the page content takes the full width; the bottom tab bar replaces the nav. */
	.sidebar.sidebar-rail {
		height: 960px;
		padding: 16px 12px;
	}
	.sidebar-rail .sidebar-brand {
		gap: 10px;
		height: 26px;
		padding: 0 10px;
		font-size: 13px;
	}
	.sidebar-rail .sidebar-logo {
		width: 12px;
		height: 12px;
	}
	.sidebar-rail .sidebar-nav {
		gap: 3px;
		margin-top: 18px;
	}
	.sidebar-rail .sidebar-item {
		gap: 10px;
		height: 45px;
		padding: 0 10px;
		border-radius: 6px;
		font-size: 12px;
		font-weight: 400;
		line-height: 1.4;
	}
	.sidebar-rail .sidebar-item-current {
		background: var(--hx-color-border);
	}
	.sidebar-rail .sidebar-count {
		min-width: 18px;
		height: 14px;
		padding: 0;
		font-size: 10px;
		font-weight: 700;
		line-height: 14px;
	}
	.sidebar-rail .sidebar-count-error {
		color: var(--hx-color-primary-contrast);
	}
	.sidebar-rail .sidebar-slot {
		left: 220px;
		width: 1220px;
		height: 960px;
	}
	/* The PrivateBrowserViewerPage variant: the current row sits on the raised surface token, the approved 37px band.
	   Two classes outrank the translucent selection tint in sidebar-base.css. */
	.sidebar.sidebar-viewer .sidebar-item-current {
		background: var(--hx-color-surface-raised);
	}
	@media (max-width: 600px) {
		.sidebar.sidebar-rail {
			flex: 1 1 auto;
			width: 100%;
			height: auto;
			padding: 0;
			border-right: 0;
		}
		.sidebar-rail .sidebar-brand,
		.sidebar-rail .sidebar-nav,
		.sidebar-rail .sidebar-foot {
			display: none;
		}
		.sidebar-rail .sidebar-slot {
			position: static;
			width: auto;
			height: auto;
			overflow: visible;
		}
	}
</style>
