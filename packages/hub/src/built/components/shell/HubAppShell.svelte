<script lang="ts">
	import type { Snippet } from 'svelte';

	export type HubShellNavId =
		| 'home'
		| 'tasks'
		| 'reminders'
		| 'agents'
		| 'projects'
		| 'plans'
		| 'explore'
		| 'settings'
		| 'vault';

	let {
		activeNav = 'home',
		title = 'Harness',
		userInitials = 'SR',
		userName = 'Sam',
		children
	}: {
		activeNav?: HubShellNavId;
		title?: string;
		userInitials?: string;
		userName?: string;
		children: Snippet;
	} = $props();

	const DESKTOP_NAV: Array<{ id: HubShellNavId; label: string; href: string }> = [
		{ id: 'home', label: 'Home', href: '/' },
		{ id: 'tasks', label: 'Tasks', href: '/tasks' },
		{ id: 'reminders', label: 'Reminders', href: '/reminders' },
		{ id: 'agents', label: 'Agents', href: '/agents' },
		{ id: 'projects', label: 'Projects', href: '/projects' },
		{ id: 'plans', label: 'Plans', href: '/plans' },
		{ id: 'explore', label: 'Explore', href: '/explore' },
		{ id: 'settings', label: 'Settings', href: '/settings' },
		{ id: 'vault', label: 'Vault', href: '/vault' }
	];

	const PHONE_TABS: Array<{ id: HubShellNavId; label: string; href: string }> = [
		{ id: 'home', label: 'Home', href: '/' },
		{ id: 'tasks', label: 'Tasks', href: '/tasks' },
		{ id: 'reminders', label: 'Reminders', href: '/reminders' },
		{ id: 'agents', label: 'Agents', href: '/agents' },
		{ id: 'explore', label: 'More', href: '/explore' }
	];
</script>

<div class="hub-shell">
	<aside class="hub-sidebar" aria-label="App navigation">
		<nav class="hub-side-nav">
			{#each DESKTOP_NAV as item (item.id)}
				<!-- eslint-disable svelte/no-navigation-without-resolve -->
				<a
					class="hub-side-link"
					href={item.href}
					aria-current={activeNav === item.id ? 'page' : undefined}
				>
					<span>{item.label}</span>
				</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			{/each}
		</nav>
		<footer class="hub-side-foot">
			<span class="hub-avatar" aria-hidden="true">{userInitials}</span>
			<span class="hub-user-name">{userName}</span>
		</footer>
	</aside>

	<div class="hub-shell-main">
		<header class="hub-mobile-top">
			<span class="hub-mobile-icon" aria-hidden="true">≡</span>
			<span class="hub-mobile-title">{title}</span>
			<span class="hub-mobile-pill">
				<span class="hub-avatar hub-avatar-sm" aria-hidden="true">{userInitials}</span>
			</span>
		</header>

		<div class="hub-shell-body">
			{@render children()}
		</div>

		<nav class="hub-tabbar" aria-label="Primary tabs">
			{#each PHONE_TABS as tab (tab.id)}
				{@const isCurrent =
					activeNav === tab.id ||
					(tab.id === 'explore' &&
						['projects', 'plans', 'explore', 'settings', 'vault'].includes(activeNav))}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<a class="hub-tab" href={tab.href} aria-current={isCurrent ? 'page' : undefined}>
					<span>{tab.label}</span>
				</a>
			{/each}
		</nav>
	</div>
</div>

<style>
	.hub-shell {
		display: grid;
		grid-template-columns: 14rem minmax(0, 1fr);
		min-height: 100dvh;
		background: var(--hx-color-background);
		color: var(--hx-color-text);
		font-family: var(--hx-font-family-body);
	}
	.hub-sidebar {
		position: sticky;
		top: 0;
		height: 100dvh;
		box-sizing: border-box;
		display: grid;
		grid-template-rows: minmax(0, 1fr) auto;
		padding: var(--hx-space-20) var(--hx-space-12);
		border-right: var(--hx-border-thin) solid var(--hx-color-border);
		background: var(--hx-color-surface);
	}
	.hub-side-nav {
		display: grid;
		align-content: start;
		gap: var(--hx-space-4);
	}
	.hub-side-link {
		display: flex;
		align-items: center;
		min-height: var(--hx-space-44);
		padding: 0 var(--hx-space-14);
		border-radius: var(--hx-radius-control);
		color: var(--hx-color-text-muted);
		text-decoration: none;
		font-size: var(--hx-type-size-base);
		font-weight: var(--hx-style-weight-medium);
	}
	.hub-side-link[aria-current='page'] {
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary-ink);
		font-weight: var(--hx-style-weight-semibold);
	}
	.hub-side-foot {
		display: flex;
		align-items: center;
		gap: var(--hx-space-10);
		padding: var(--hx-space-12) var(--hx-space-8) 0;
		border-top: var(--hx-border-thin) solid var(--hx-color-border);
	}
	.hub-avatar {
		display: grid;
		place-items: center;
		width: var(--hx-space-36);
		height: var(--hx-space-36);
		border-radius: var(--hx-radius-round);
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary-ink);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-semibold);
	}
	.hub-avatar-sm {
		width: var(--hx-space-28);
		height: var(--hx-space-28);
	}
	.hub-user-name {
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
	}
	.hub-shell-main {
		display: grid;
		grid-template-rows: minmax(0, 1fr);
		min-width: 0;
		min-height: 100dvh;
	}
	.hub-shell-body {
		min-width: 0;
		min-height: 100dvh;
		display: grid;
	}
	.hub-mobile-top,
	.hub-tabbar {
		display: none;
	}
	@media (max-width: 899px) {
		.hub-shell {
			grid-template-columns: minmax(0, 1fr);
		}
		.hub-sidebar {
			display: none;
		}
		.hub-shell-main {
			grid-template-rows: auto minmax(0, 1fr);
		}
		.hub-shell-body {
			min-height: 0;
			padding-bottom: var(--hx-space-88);
		}
		.hub-mobile-top {
			display: flex;
			align-items: center;
			justify-content: space-between;
			padding: var(--hx-space-12) var(--hx-space-16);
			background: var(--hx-color-background);
		}
		.hub-mobile-icon,
		.hub-mobile-pill {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			min-width: var(--hx-space-40);
			min-height: var(--hx-space-40);
			padding: 0 var(--hx-space-8);
			border-radius: var(--hx-radius-pill);
			background: var(--hx-color-surface-card);
			border: var(--hx-border-thin) solid var(--hx-color-border);
			color: var(--hx-color-text);
		}
		.hub-mobile-title {
			font-size: var(--hx-type-size-lg);
			font-weight: var(--hx-style-weight-semibold);
		}
		.hub-tabbar {
			position: fixed;
			left: var(--hx-space-12);
			right: var(--hx-space-12);
			bottom: var(--hx-space-12);
			z-index: var(--hx-layer-popover);
			display: grid;
			grid-template-columns: repeat(5, minmax(0, 1fr));
			gap: var(--hx-space-4);
			padding: var(--hx-space-6);
			border-radius: var(--hx-radius-pill);
			border: var(--hx-border-thin) solid var(--hx-color-border-strong);
			background: var(--hx-color-surface-card);
			box-shadow: var(--hx-shadow-float);
		}
		.hub-tab {
			display: grid;
			place-items: center;
			min-height: var(--hx-space-44);
			border-radius: var(--hx-radius-pill);
			color: var(--hx-color-text-muted);
			text-decoration: none;
			font-size: var(--hx-type-size-xs);
			font-weight: var(--hx-style-weight-medium);
		}
		.hub-tab[aria-current='page'] {
			background: var(--hx-color-surface-raised);
			color: var(--hx-color-text);
			font-weight: var(--hx-style-weight-semibold);
		}
	}
</style>
