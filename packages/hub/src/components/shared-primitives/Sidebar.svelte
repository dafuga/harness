<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_hfjbd7lkr5 -->
<script module lang="ts">
	import type { SidebarItem } from './Sidebar.types';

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
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		brand,
		items,
		settings,
		children
	}: { brand: string; items: SidebarItem[]; settings: SidebarItem | string; children?: Snippet } =
		$props();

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

{#snippet navLink(item: SidebarItem, index: number | undefined)}
	<hx-a
		class={item.active ? 'sidebar-item sidebar-item-current' : 'sidebar-item'}
		href={item.href}
		aria-current={item.active ? 'page' : undefined}
		onclick={item.onclick}
	>
		{@render navIcon(index)}
		<hx-span>{item.label}</hx-span>
		{#if item.count}
			<hx-span class="sidebar-count sidebar-count-{item.tone ?? 'primary'}">{item.count}</hx-span>
		{/if}
	</hx-a>
{/snippet}

<hx-aside class="sidebar" data-harness-component="sidebar">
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
		background: var(--hx-color-error);
		color: var(--hx-color-primary-contrast);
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

	/* Phones use their own layout and the tab bar instead of this sidebar: the page takes the full width. */
	@media (max-width: 600px) {
		.sidebar {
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
		.sidebar-slot {
			position: static;
			width: 100%;
			height: auto;
		}
	}
</style>
