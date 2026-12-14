<script lang="ts">
	import { page } from '$app/state';
	import './HubPagesShell.css';
	import './HubPagesShell.layout.css';
	import type { HubPagesShellProps, HubShellNavItem } from './HubPagesShell.types';

	const navItems: readonly HubShellNavItem[] = [
		{
			id: 'home',
			href: '/home',
			label: 'Home',
			icon: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1z"/>'
		},
		{
			id: 'tasks',
			href: '/tasks',
			label: 'Tasks',
			icon: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>'
		},
		{
			id: 'needs-you',
			href: '/needs-you',
			label: 'Needs you',
			icon: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 4h.01"/>'
		},
		{
			id: 'reminders',
			href: '/reminders',
			label: 'Reminders',
			icon: '<path d="M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>'
		},
		{
			id: 'agents',
			href: '/agents',
			label: 'Agents',
			icon: '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0M14 15a4.5 4.5 0 0 1 6.5 4"/>'
		},
		{
			id: 'projects',
			href: '/projects',
			label: 'Projects',
			icon: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'
		},
		{
			id: 'scheduled',
			href: '/scheduled',
			label: 'Scheduled',
			icon: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>'
		},
		{
			id: 'plans',
			href: '/plans',
			label: 'Plans',
			icon: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>'
		},
		{
			id: 'settings',
			href: '/settings',
			label: 'Settings',
			icon: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 .3-1.8v.1a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>'
		},
		{
			id: 'vault',
			href: '/vault',
			label: 'Vault',
			icon: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'
		}
	];

	let {
		children,
		topbarActions,
		pathname,
		workScope,
		personalScope,
		account,
		chiefOfStaff,
		morePhone,
		accountIdentityNameAvatar,
		activeScopeWorkPersonal
	}: HubPagesShellProps = $props();

	function routePathname(): string | undefined {
		try {
			return page.url.pathname;
		} catch {
			return undefined;
		}
	}

	const activeNav = $derived.by(() => {
		const raw = pathname ?? routePathname();
		if (raw === undefined) return null;
		const path = raw.split(/[?#]/)[0].replace(/^\/preview(?=\/|$)/, '');
		if (/^\/needs-you(?:\/[^/]+)?\/?$/.test(path)) return 'needs-you';
		const segment = path.split('/').filter(Boolean)[0];
		if (!segment) return 'home';
		if (segment === 'needs-you') return null;
		return navItems.find((item) => item.id === segment)?.id ?? null;
	});

	let morePanel: HTMLElement;
	let expanded = $state(false);
</script>

{#snippet destination(item: HubShellNavItem, sidebar = false)}
	<a
		id={sidebar ? 'nav-' + item.id : undefined}
		class="nav-item"
		class:is-active={activeNav === item.id}
		href={item.href}
		data-page={item.id}
		aria-current={activeNav === item.id ? 'page' : undefined}
		onclick={() => morePanel?.hidePopover()}
	>
		<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">{@html item.icon}</svg>
		<span class="nav-label">{item.label}</span>
	</a>
{/snippet}

<div class="shell hub-shell">
	<header class="topbar">
		<div class="topbar-left">
			<a id="brand-logo" class="brand" href="/home" aria-label="Harness">
				<svg
					data-brand-mark="modular-h"
					aria-hidden="true"
					fill="currentColor"
					width="22"
					height="22"
					viewBox="0 0 32 32"
					><rect x="0" y="0" width="10" height="10" /><rect
						x="22"
						y="0"
						width="10"
						height="10"
					/><rect x="11" y="11" width="10" height="10" /><rect
						x="0"
						y="22"
						width="10"
						height="10"
					/><rect x="22" y="22" width="10" height="10" /></svg
				>
			</a>
			<div
				class="scope"
				role="group"
				aria-label="Workspace scope"
				data-field="activeScopeWorkPersonal"
			>
				<button
					id="scope-work"
					class="scope-btn"
					type="button"
					aria-pressed={activeScopeWorkPersonal?.trim().toLowerCase() === 'work'}
					data-action="workScope"
					onclick={workScope}>Work</button
				>
				<button
					id="scope-personal"
					class="scope-btn"
					type="button"
					aria-pressed={activeScopeWorkPersonal?.trim().toLowerCase() === 'personal'}
					data-action="personalScope"
					onclick={personalScope}>Personal</button
				>
			</div>
		</div>
		<div class="topbar-actions">
			{@render topbarActions?.()}
			<button
				id="account-btn"
				class="acct-btn"
				type="button"
				data-action="account"
				aria-label="Account"
				onclick={account}
			>
				<span class="avatar" data-field="accountIdentityNameAvatar"
					>{accountIdentityNameAvatar}</span
				>
				<span class="acct-name">Account</span>
			</button>
		</div>
	</header>

	<div class="body-row">
		<nav class="sidebar" aria-label="Primary navigation">
			{#each navItems as item (item.id)}
				{@render destination(item, true)}
			{/each}
		</nav>

		<main class="content">{@render children?.()}</main>

		<button
			id="chief-btn"
			class="chief-btn"
			type="button"
			data-action="chiefOfStaff"
			aria-label="Chief of Staff"
			onclick={chiefOfStaff}
		>
			<svg class="ico chat-ico" viewBox="0 0 24 24" aria-hidden="true"
				><path
					d="M5 6.5h14a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5H11l-4.5 3v-3H5A1.5 1.5 0 0 1 3.5 16V8A1.5 1.5 0 0 1 5 6.5z"
				/></svg
			>
			<span class="chief-full">Chief of Staff</span><span class="chief-short">Chief</span>
		</button>
	</div>

	<nav
		id="more-destinations"
		class="more-panel"
		aria-label="More destinations"
		popover="auto"
		bind:this={morePanel}
		ontoggle={() => (expanded = morePanel.matches(':popover-open'))}
	>
		{#each navItems.slice(4) as item (item.id)}
			{@render destination(item)}
		{/each}
	</nav>

	<nav class="tabbar" aria-label="Primary tabs">
		{#each navItems.slice(0, 4) as item (item.id)}
			{@render destination(item)}
		{/each}
		<button
			id="nav-more"
			class="nav-item"
			type="button"
			data-action="morePhone"
			aria-label="More"
			aria-expanded={expanded}
			aria-controls="more-destinations"
			popovertarget="more-destinations"
			onclick={morePhone}
		>
			<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"
				><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle
					cx="19"
					cy="12"
					r="1.8"
				/></svg
			>
			<span class="nav-label">More</span>
		</button>
	</nav>
</div>
