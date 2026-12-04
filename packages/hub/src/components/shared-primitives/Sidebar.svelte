<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_hfjbd7lkr5 -->
<script module lang="ts">
	import type { SidebarItem } from './Sidebar.types';

	/** A page-specific look of the sidebar; without one it draws the default sidebar. */
	type SidebarVariant = 'hub-members-page';

	export const example: { brand: string; items: SidebarItem[]; settings: SidebarItem } = {
		brand: 'Harness Hub',
		items: [
			{ label: 'Home', href: '/', active: true },
			{ label: 'Tasks', href: '/tracker-overview', count: '3', tone: 'error' },
			{ label: 'Reminders', href: '/tracker-overview', count: '2', tone: 'primary' },
			{ label: 'Agents', href: '/devices' },
			{ label: 'Projects', href: '/projects' },
			{ label: 'Scheduled', href: '/tracker-overview' },
			{ label: 'Plans', href: '/projects' }
		],
		settings: { label: 'Settings', href: '/settings' }
	};

	export const examples = {
		HubMembersPage: {
			brand: 'Harness Hub',
			items: [
				{ label: 'Home', href: '/' },
				{ label: 'Tasks', href: '/tracker-overview' },
				{ label: 'Reminders', href: '/tracker-overview' },
				{ label: 'Lists', href: '/lists' },
				{ label: 'Agents', href: '/devices' },
				{ label: 'Projects', href: '/projects', active: true },
				{ label: 'Scheduled', href: '/tracker-overview' },
				{ label: 'Plans', href: '/plans' }
			],
			settings: { label: 'Settings', href: '/settings' },
			variant: 'hub-members-page' as const
		}
	};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		brand,
		items,
		settings,
		children,
		variant
	}: {
		brand: string;
		items: SidebarItem[];
		settings: SidebarItem | string;
		children?: Snippet;
		variant?: SidebarVariant;
	} = $props();

	const settingsLink = $derived(
		typeof settings === 'string' ? { label: settings, href: '/settings' } : settings
	);
</script>

<!-- Nav icons are fixed design markup chosen by nav position (0-6 in order, 7 for Settings). -->
{#snippet navIcon(index: number | undefined)}
	{#if index === 0}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-path
				d="M2.5 7.2 8 2.6l5.5 4.6v6.2a.7.7 0 0 1-.7.7H9.5V10h-3v4H3.2a.7.7 0 0 1-.7-.7z"
			/></hx-svg
		>
	{:else if index === 1}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-rect x="2.5" y="3" width="3" height="10" rx=".6" /><hx-svg-rect
				x="6.5"
				y="3"
				width="3"
				height="6.5"
				rx=".6"
			/><hx-svg-rect x="10.5" y="3" width="3" height="8" rx=".6" /></hx-svg
		>
	{:else if index === 2}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-path d="M4 10.5V7a4 4 0 0 1 8 0v3.5l1.2 1.5H2.8z" /><hx-svg-path
				d="M6.5 14h3"
			/></hx-svg
		>
	{:else if index === 3}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-rect x="3" y="5" width="10" height="8" rx="2" /><hx-svg-path
				d="M8 5V2.8M1.5 8.5v1.5M14.5 8.5v1.5M6 9h.01M10 9h.01"
			/></hx-svg
		>
	{:else if index === 4}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-path
				d="M2.5 4.2a1 1 0 0 1 1-1h2.6l1.4 1.5h5a1 1 0 0 1 1 1v6.3a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"
			/></hx-svg
		>
	{:else if index === 5}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-rect x="2.5" y="3.5" width="11" height="10" rx="1.5" /><hx-svg-path
				d="M2.5 7h11M5.5 2v3M10.5 2v3"
			/></hx-svg
		>
	{:else if index === 6}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-path d="M4 2.5h5.2L12.5 5.8v7.7H4z" /><hx-svg-path
				d="M6.5 8.5h3.5M6.5 11h3.5"
			/></hx-svg
		>
	{:else}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-path d="M2.5 5h11M2.5 11h11" /><hx-svg-circle
				class="sidebar-knob"
				cx="6"
				cy="5"
				r="1.6"
			/><hx-svg-circle class="sidebar-knob" cx="10.5" cy="11" r="1.6" /></hx-svg
		>
	{/if}
{/snippet}

<!-- The hub members page draws its own nav icons by position: 0-7 in order; Settings (no index) takes the last glyph. -->
{#snippet membersNavIcon(index: number | undefined)}
	{#if index === 0}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-path d="M2.5 7.5 8 3l5.5 4.5V13a.5.5 0 0 1-.5.5H3a.5.5 0 0 1-.5-.5z" /></hx-svg
		>
	{:else if index === 1}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-path d="M3 4h10M3 8h10M3 12h6" /></hx-svg
		>
	{:else if index === 2}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-path d="M4 11V7a4 4 0 0 1 8 0v4l1 1H3z" /><hx-svg-path d="M6.5 13.5h3" /></hx-svg
		>
	{:else if index === 3}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-path d="M5 4h8M5 8h8M5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01" /></hx-svg
		>
	{:else if index === 4}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-circle cx="8" cy="6" r="3" /><hx-svg-path d="M3 14a5 5 0 0 1 10 0" /></hx-svg
		>
	{:else if index === 5}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-path
				d="M2.5 4.5a1 1 0 0 1 1-1h3l1.5 1.5h4.5a1 1 0 0 1 1 1v5.5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"
			/></hx-svg
		>
	{:else if index === 6}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-rect x="2.5" y="3.5" width="11" height="10" rx="1.5" /><hx-svg-path
				d="M2.5 7h11"
			/></hx-svg
		>
	{:else if index === 7}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-rect x="3.5" y="2.5" width="9" height="11" rx="1.5" /><hx-svg-path
				d="M6 6h4M6 9h4"
			/></hx-svg
		>
	{:else}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-circle cx="8" cy="8" r="2.5" /><hx-svg-path
				d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4"
			/></hx-svg
		>
	{/if}
{/snippet}

{#snippet navLink(item: SidebarItem, index: number | undefined)}
	<hx-a
		class={item.active ? 'sidebar-item sidebar-item-current' : 'sidebar-item'}
		href={item.href}
		aria-current={item.active ? 'page' : undefined}
		onclick={item.onclick}
	>
		{#if variant === 'hub-members-page'}
			{@render membersNavIcon(index)}
		{:else}
			{@render navIcon(index)}
		{/if}
		<hx-span>{item.label}</hx-span>
		{#if item.count}
			<hx-span class="sidebar-count sidebar-count-{item.tone ?? 'primary'}">{item.count}</hx-span>
		{/if}
	</hx-a>
{/snippet}

<hx-aside
	class={variant ? `sidebar sidebar-${variant}` : 'sidebar'}
	data-harness-component="sidebar"
>
	<hx-div class="sidebar-brand">
		<hx-svg class="sidebar-logo" viewBox="0 0 14 14" aria-hidden="true"
			><hx-svg-rect width="14" height="14" rx="4" /></hx-svg
		>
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
	.sidebar {
		position: relative;
		box-sizing: border-box;
		display: flex;
		flex: 0 0 220px;
		flex-direction: column;
		width: 220px;
		height: 898px;
		padding: 18px 12px 20px 12px;
		background: var(--hx-color-surface);
		border-right: 1px solid var(--hx-color-border);
	}
	.sidebar-brand {
		display: flex;
		align-items: center;
		gap: 14px;
		height: 24px;
		padding: 0 12px;
		font-size: 15px;
		font-weight: 600;
		color: var(--hx-color-text);
		white-space: nowrap;
	}
	.sidebar-nav {
		display: flex;
		flex-direction: column;
		gap: 11px;
		margin-top: 20px;
	}
	.sidebar-foot {
		display: flex;
		flex-direction: column;
		margin-top: auto;
	}
	.sidebar-item {
		display: flex;
		align-items: center;
		gap: 14px;
		height: 37px;
		padding: 0 12px 0 13px;
		border-radius: 8px;
		font-size: 14px;
		font-weight: 500;
		color: var(--hx-color-text);
		text-decoration: none;
		white-space: nowrap;
	}
	.sidebar-item-current {
		background: var(--hx-color-selected);
	}
	.sidebar-count {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 20px;
		height: 20px;
		margin-left: auto;
		padding: 0 6px;
		border-radius: 999px;
		font-size: 11px;
		font-weight: 600;
		line-height: 1;
		font-variant-numeric: tabular-nums;
	}
	.sidebar-count-error {
		background: var(--hx-color-error-fill);
		color: var(--hx-color-on-error);
	}
	.sidebar-count-primary {
		background: var(--hx-color-primary-fill);
		color: var(--hx-color-text);
	}
	.sidebar-icon {
		flex: none;
		width: 16px;
		height: 16px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.sidebar-knob {
		fill: var(--hx-color-surface);
		stroke: none;
	}
	.sidebar-logo {
		flex: none;
		width: 14px;
		height: 14px;
		fill: var(--hx-color-primary-fill);
	}
	.sidebar-slot {
		position: absolute;
		top: 0;
		left: 220px;
		box-sizing: border-box;
		width: 1220px;
		height: 898px;
		overflow: auto;
	}

	/* Hub members page: its own 232px sidebar over a 1208px slot, from the design values. */
	.sidebar-hub-members-page {
		flex: 0 0 232px;
		width: 232px;
		height: 640px;
		padding: 24px 16px;
	}
	.sidebar-hub-members-page .sidebar-brand {
		gap: 10px;
		height: 18px;
		padding: 0 10px;
		font-weight: 700;
	}
	.sidebar-hub-members-page .sidebar-logo {
		width: 18px;
		height: 18px;
	}
	.sidebar-hub-members-page .sidebar-nav {
		gap: 4px;
		margin-top: 28px;
	}
	.sidebar-hub-members-page .sidebar-item {
		gap: 12px;
		height: 36px;
		padding: 0 10px;
		font-size: 14px;
		font-weight: 400;
		color: var(--hx-color-text-supporting);
	}
	.sidebar-hub-members-page .sidebar-item-current {
		font-weight: 600;
		color: var(--hx-color-text);
	}
	.sidebar-hub-members-page .sidebar-slot {
		left: 232px;
		width: 1208px;
		height: 640px;
	}

	/* Phones use their own layout and the tab bar instead of this sidebar: the page takes the full width. */
	@media (max-width: 600px) {
		.sidebar,
		.sidebar-hub-members-page {
			display: block;
			width: 100%;
			height: auto;
			padding: 0;
			background: none;
			border-right: 0;
		}
		.sidebar-hub-members-page {
			flex: 0 0 auto;
		}
		.sidebar-brand,
		.sidebar-nav,
		.sidebar-foot {
			display: none;
		}
		.sidebar-slot,
		.sidebar-hub-members-page .sidebar-slot {
			position: static;
			width: 100%;
			height: auto;
		}
	}
</style>
