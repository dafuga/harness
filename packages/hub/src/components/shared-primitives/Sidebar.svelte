<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_hfjbd7lkr5 -->
<script module lang="ts">
	import type { SidebarItem, SidebarVariant } from './Sidebar.types';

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

	/** The VaultRequestsPage design: a 232x640 sidebar with a 10px dot logo and no brand text. */
	export const examples = {
		VaultRequestReviewDialog: {
			brand: 'Harness Hub',
			items: [
				{ label: 'Home', href: '/' },
				{ label: 'Tasks', href: '/tracker-overview' },
				{ label: 'Reminders', href: '/tracker-overview' },
				{ label: 'Agents', href: '/devices' },
				{ label: 'Projects', href: '/projects' },
				{ label: 'Scheduled', href: '/tracker-overview' },
				{ label: 'Plans', href: '/projects' }
			],
			settings: { label: 'Settings', href: '/settings' },
			variant: 'vault-request-review-dialog'
		},
		VaultRequestsPage: {
			brand: '',
			items: [
				{ label: 'Home', href: '/' },
				{ label: 'Tasks', href: '/tracker-overview' },
				{ label: 'Reminders', href: '/tracker-overview' },
				{ label: 'Agents', href: '/devices' },
				{ label: 'Projects', href: '/projects' },
				{ label: 'Scheduled', href: '/tracker-overview' },
				{ label: 'Plans', href: '/projects' }
			],
			settings: { label: 'Settings', href: '/settings' },
			variant: 'vault-requests'
		},
		HubMembersPage: {
			brand: 'Harness Hub',
			items: [
				{ label: 'Home', href: '/' },
				{ label: 'Tasks', href: '/tracker-overview' },
				{ label: 'Reminders', href: '/tracker-overview' },
				{ label: 'Lists', href: '/projects' },
				{ label: 'Agents', href: '/devices' },
				{ label: 'Projects', href: '/projects', active: true },
				{ label: 'Scheduled', href: '/tracker-overview' },
				{ label: 'Plans', href: '/projects' }
			],
			settings: { label: 'Settings', href: '/settings' },
			variant: 'hub-members-page'
		},
		PrivateBrowsersPage: {
			brand: 'Harness Hub',
			items: [
				{ label: 'Home', href: '/' },
				{ label: 'Tasks', href: '/tracker-overview', count: '3', tone: 'error' },
				{ label: 'Reminders', href: '/tracker-overview', count: '2', tone: 'primary' },
				{ label: 'Agents', href: '/devices' },
				{ label: 'Projects', href: '/projects' },
				{ label: 'Scheduled', href: '/tracker-overview' },
				{ label: 'Plans', href: '/projects' }
			],
			settings: { label: 'Settings', href: '/settings' },
			variant: 'private-browsers-page'
		},
		PrivateBrowserViewerPage: {
			brand: 'Harness Hub',
			items: [
				{ label: 'Home', href: '/' },
				{ label: 'Tasks', href: '/tracker-overview', count: '3', tone: 'error', active: true },
				{ label: 'Reminders', href: '/tracker-overview', count: '2', tone: 'primary' },
				{ label: 'Agents', href: '/devices' },
				{ label: 'Projects', href: '/projects' },
				{ label: 'Scheduled', href: '/tracker-overview' },
				{ label: 'Plans', href: '/projects' }
			],
			settings: { label: 'Settings', href: '/settings' },
			variant: 'private-browser-viewer-page'
		},
		HubBrowserViewerDialog: {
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
			settings: { label: 'Settings', href: '/settings' },
			variant: 'hub-browser-viewer-dialog'
		}
	} satisfies {
		HubBrowserViewerDialog: {
			brand: string;
			items: SidebarItem[];
			settings: SidebarItem;
			variant: SidebarVariant;
		};
		PrivateBrowserViewerPage: {
			brand: string;
			items: SidebarItem[];
			settings: SidebarItem;
			variant: SidebarVariant;
		};
		PrivateBrowsersPage: {
			brand: string;
			items: SidebarItem[];
			settings: SidebarItem;
			variant: SidebarVariant;
		};
		VaultRequestsPage: {
			brand: string;
			items: SidebarItem[];
			settings: SidebarItem;
			variant: SidebarVariant;
		};
		VaultRequestReviewDialog: {
			brand: string;
			items: SidebarItem[];
			settings: SidebarItem;
			variant: SidebarVariant;
		};
		HubMembersPage: {
			brand: string;
			items: SidebarItem[];
			settings: SidebarItem;
			variant: SidebarVariant;
		};
	};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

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

	const settingsLink = $derived(
		typeof settings === 'string' ? { label: settings, href: '/settings' } : settings
	);
	const vault = $derived(variant === 'vault-requests');
	const review = $derived(variant === 'vault-request-review-dialog');
	const members = $derived(variant === 'hub-members-page');
	const privateBrowsers = $derived(variant === 'private-browsers-page');
	const viewer = $derived(variant === 'private-browser-viewer-page');
	const hubBrowserViewerDialog = $derived(variant === 'hub-browser-viewer-dialog');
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

<!-- The VaultRequestsPage design icons, drawn for the `vault-requests` variant only. -->
{#snippet vaultNavIcon(index: number | undefined)}
	{#if index === 0}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-path
				d="M2.5 7.2 8 2.8l5.5 4.4V13a.5.5 0 0 1-.5.5H9.5V10h-3v3.5H3a.5.5 0 0 1-.5-.5z"
			/></hx-svg
		>
	{:else if index === 1}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-rect x="2.5" y="3" width="3" height="10" rx=".6" /><hx-svg-rect
				x="6.5"
				y="3"
				width="3"
				height="10"
				rx=".6"
			/><hx-svg-path d="M11.2 3.4l2.3.6-1.9 9.2-2.3-.6z" /></hx-svg
		>
	{:else if index === 2}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-path d="M4 11V7a4 4 0 0 1 8 0v4l1 1.3H3z" /><hx-svg-path d="M6.5 13.5h3" /></hx-svg
		>
	{:else if index === 3}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-rect x="3" y="5" width="10" height="8" rx="2" /><hx-svg-path
				d="M8 5V3"
			/><hx-svg-path d="M6 9h.01M10 9h.01" /></hx-svg
		>
	{:else if index === 4}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-path
				d="M2.5 4.5a1 1 0 0 1 1-1h2.6l1.4 1.5h5a1 1 0 0 1 1 1v5.5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"
			/></hx-svg
		>
	{:else if index === 5}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-rect x="2.5" y="3.5" width="11" height="10" rx="1.5" /><hx-svg-path
				d="M2.5 6.5h11M5.5 2v2.5M10.5 2v2.5"
			/></hx-svg
		>
	{:else if index === 6}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-path d="M4 2.5h5l3 3v8H4z" /><hx-svg-path d="M6.5 9h3M6.5 11.5h3" /></hx-svg
		>
	{:else}
		<hx-svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"
			><hx-svg-path d="M3 5h10M3 11h10" /><hx-svg-circle cx="6" cy="5" r="1.5" /><hx-svg-circle
				cx="10"
				cy="11"
				r="1.5"
			/></hx-svg
		>
	{/if}
{/snippet}

<!-- The VaultRequestReviewDialog design icons (24px grid), drawn for the `vault-request-review-dialog` variant only. -->
{#snippet reviewNavIcon(index: number | undefined)}
	{#if index === 0}
		<hx-svg class="sidebar-icon" viewBox="0 0 24 24" aria-hidden="true"
			><hx-svg-path d="M3 11l9-8 9 8v10H3z" /></hx-svg
		>
	{:else if index === 1}
		<hx-svg class="sidebar-icon" viewBox="0 0 24 24" aria-hidden="true"
			><hx-svg-path d="M4 4h6v16H4zM14 4h6v10h-6z" /></hx-svg
		>
	{:else if index === 2}
		<hx-svg class="sidebar-icon" viewBox="0 0 24 24" aria-hidden="true"
			><hx-svg-path d="M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4" /></hx-svg
		>
	{:else if index === 3}
		<hx-svg class="sidebar-icon" viewBox="0 0 24 24" aria-hidden="true"
			><hx-svg-rect x="4" y="8" width="16" height="11" rx="3" /><hx-svg-path d="M12 4v4" /></hx-svg
		>
	{:else if index === 4}
		<hx-svg class="sidebar-icon" viewBox="0 0 24 24" aria-hidden="true"
			><hx-svg-path d="M3 6h7l2 2h9v11H3z" /></hx-svg
		>
	{:else if index === 5}
		<hx-svg class="sidebar-icon" viewBox="0 0 24 24" aria-hidden="true"
			><hx-svg-rect x="4" y="5" width="16" height="15" rx="2" /><hx-svg-path
				d="M4 10h16M9 3v4M15 3v4"
			/></hx-svg
		>
	{:else if index === 6}
		<hx-svg class="sidebar-icon" viewBox="0 0 24 24" aria-hidden="true"
			><hx-svg-path d="M6 3h9l4 4v14H6zM9 12h7M9 16h7" /></hx-svg
		>
	{:else if index === undefined}
		<hx-svg class="sidebar-icon" viewBox="0 0 24 24" aria-hidden="true"
			><hx-svg-path d="M4 8h10M18 8h2M4 16h2M10 16h10" /></hx-svg
		>
	{:else}
		{@render navIcon(index)}
	{/if}
{/snippet}

<!-- The HubMembersPage design icons (16 grid), drawn for the `hub-members-page` variant only; index 7 is Plans, undefined is Settings. -->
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
		{#if vault}
			{@render vaultNavIcon(index)}
		{:else if review}
			{@render reviewNavIcon(index)}
		{:else if members}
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
	class={vault
		? 'sidebar sidebar-vault'
		: review
			? 'sidebar sidebar-review'
			: members
				? 'sidebar sidebar-members'
				: privateBrowsers
					? 'sidebar sidebar-private'
					: viewer
						? 'sidebar sidebar-private sidebar-viewer'
						: hubBrowserViewerDialog
							? 'sidebar sidebar-private sidebar-hub-browser-viewer-dialog'
							: 'sidebar'}
	data-harness-component="sidebar"
>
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

	/* The VaultRequestsPage variant: 232x640 with the design's spacing, colours and 13px labels. */
	.sidebar-vault {
		flex: 0 0 232px;
		width: 232px;
		height: 640px;
		padding: 18px 12px;
		border-right: 1px solid var(--hx-color-surface-card-line);
	}
	.sidebar-vault .sidebar-brand {
		gap: 0;
		height: 32px;
		margin-bottom: 12px;
		padding: 0 10px;
	}
	.sidebar-vault .sidebar-logo {
		width: 10px;
		height: 10px;
		fill: var(--hx-color-primary-fill);
	}
	.sidebar-vault .sidebar-nav {
		gap: 2px;
		margin-top: 0;
	}
	.sidebar-vault .sidebar-item {
		gap: 10px;
		height: 34px;
		padding: 0 10px;
		font-size: 13px;
		color: var(--hx-color-chip-grey-text);
	}
	.sidebar-vault .sidebar-icon {
		color: var(--hx-color-chip-grey-text);
	}
	.sidebar-vault .sidebar-slot {
		left: 232px;
		width: 1208px;
		height: 640px;
	}

	/* The VaultRequestReviewDialog variant: 240x1240 with 36px rows, 13px grey labels and a 15px bold brand. */
	.sidebar-review {
		flex: 0 0 240px;
		width: 240px;
		height: 1240px;
		padding: 20px 12px;
		background: var(--hx-color-surface);
		border-right: 1px solid var(--hx-color-surface-card-line);
	}
	.sidebar-review .sidebar-brand {
		gap: 10px;
		height: auto;
		padding: 0 8px 20px;
		font-size: 15px;
		font-weight: 700;
	}
	.sidebar-review .sidebar-logo {
		width: 12px;
		height: 12px;
		fill: var(--hx-color-primary-fill);
	}
	.sidebar-review .sidebar-nav {
		gap: 6px;
		margin-top: 6px;
	}
	.sidebar-review .sidebar-item {
		gap: 12px;
		height: 36px;
		padding: 0 12px;
		font-size: 13px;
		font-weight: 400;
		color: var(--hx-color-chip-grey-text);
	}
	.sidebar-review .sidebar-icon {
		color: var(--hx-color-chip-grey-text);
	}
	.sidebar-review .sidebar-slot {
		left: 240px;
		width: 1200px;
		height: 1240px;
	}

	/* The HubMembersPage variant: 232x640 with 24px/16px padding, 36px rows, 14px labels and a 15px bold brand. */
	.sidebar-members {
		flex: 0 0 232px;
		width: 232px;
		height: 640px;
		padding: 24px 16px;
		border-right: 1px solid var(--hx-color-border);
	}
	.sidebar-members .sidebar-brand {
		gap: 10px;
		height: auto;
		margin-bottom: 28px;
		padding: 0 10px;
		font-size: 15px;
		font-weight: 700;
	}
	.sidebar-members .sidebar-logo {
		width: 18px;
		height: 18px;
		fill: var(--hx-color-primary-fill);
	}
	.sidebar-members .sidebar-nav {
		gap: 4px;
		margin-top: 0;
	}
	.sidebar-members .sidebar-item {
		gap: 12px;
		height: 36px;
		padding: 0 10px;
		font-size: 14px;
		font-weight: 400;
		color: var(--hx-color-text-supporting);
	}
	.sidebar-members .sidebar-item-current {
		font-weight: 600;
		color: var(--hx-color-text);
	}
	.sidebar-members .sidebar-icon {
		color: var(--hx-color-text-supporting);
	}
	.sidebar-members .sidebar-item-current .sidebar-icon {
		color: var(--hx-color-text);
	}
	.sidebar-members .sidebar-slot {
		left: 232px;
		width: 1208px;
		height: 640px;
	}

	/* The PrivateBrowsersPage variant: 220x760 with a card-line border, 1.4 line height labels and a primary-contrast error count. */
	.sidebar-private {
		--sidebar-rail-height: 760px;
		height: var(--sidebar-rail-height);
		border-right: 1px solid var(--hx-color-surface-card-line);
	}
	.sidebar-private .sidebar-item {
		line-height: 1.4;
	}
	.sidebar-private .sidebar-icon {
		color: var(--hx-color-text);
	}
	.sidebar-private .sidebar-count-error {
		color: var(--hx-color-primary-contrast);
	}
	.sidebar-private .sidebar-slot {
		left: 220px;
		width: 1220px;
		height: var(--sidebar-rail-height);
	}
	/* The PrivateBrowserViewerPage variant: the private rail at 220x800 with its page-content slot at the same height. */
	.sidebar-viewer {
		--sidebar-rail-height: 800px;
	}
	/* The HubBrowserViewerDialog variant: the private rail at 220x898 with Home as the only selected row, on a raised chip. */
	.sidebar-hub-browser-viewer-dialog {
		--sidebar-rail-height: 898px;
	}
	.sidebar-hub-browser-viewer-dialog .sidebar-item-current {
		background: var(--hx-color-surface-raised);
	}
	@media (max-width: 600px) {
		.sidebar-private {
			display: block;
			width: 100%;
			height: auto;
			padding: 0;
			background: none;
			border-right: 0;
		}
		.sidebar-private .sidebar-brand,
		.sidebar-private .sidebar-nav,
		.sidebar-private .sidebar-foot {
			display: none;
		}
		.sidebar-private .sidebar-slot {
			position: static;
			width: 100%;
			height: auto;
		}
	}

	/* Phones use their own layout and the tab bar instead of this sidebar: the page takes the full width. */
	@media (max-width: 600px) {
		.sidebar,
		.sidebar-vault,
		.sidebar-review,
		.sidebar-members {
			display: block;
			width: 100%;
			height: auto;
			padding: 0;
			background: none;
			border-right: 0;
		}
		.sidebar-brand,
		.sidebar-nav,
		.sidebar-foot {
			display: none;
		}
		.sidebar-slot,
		.sidebar-vault .sidebar-slot,
		.sidebar-review .sidebar-slot,
		.sidebar-members .sidebar-slot {
			position: static;
			width: 100%;
			height: auto;
		}
	}
</style>
