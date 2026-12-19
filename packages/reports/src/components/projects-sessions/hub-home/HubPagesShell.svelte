<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_tdyzwbeokc -->
<script lang="ts">
	import BrandMark from '$reports/components/shared-primitives/BrandMark.svelte';
	import type { Snippet } from 'svelte';
	import '$reports/lib/styles/hub-home/personal-shell.css';
	import '$reports/lib/styles/hub-home/personal-shell-scope.css';
	import '$reports/lib/styles/hub-home/personal-shell-responsive.css';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
	import HubHomeDashboard from './HubHomeDashboard.svelte';
	import HubScopeSwitch from './HubScopeSwitch.svelte';
	import type {
		HubDashboardTile,
		HubGlobalAlerts,
		HubPageId,
		HubPageLink
	} from './hubPagesShell.types';

	let {
		activePage,
		scope,
		alerts,
		pageScope = false,
		mockMode = false,
		tiles = [],
		onNavigate,
		onScopeChange,
		onOpenVault,
		vaultError = '',
		children,
		home,
		computers,
		meter,
		quota
	}: {
		activePage: HubPageId;
		scope: HubScope;
		alerts: HubGlobalAlerts;
		pageScope?: boolean;
		mockMode?: boolean;
		tiles?: HubDashboardTile[];
		onNavigate: (page: HubPageId) => void;
		onScopeChange: (next: HubScope) => void;
		onOpenVault?: () => void;
		vaultError?: string;
		children?: Snippet;
		home?: Snippet;
		computers?: Snippet;
		meter?: Snippet;
		quota?: Snippet;
	} = $props();

	// Work and Personal are scopes, never pages: there is no Personal entry in the navigation.
	const icons = {
		home: 'M3 10.5 12 3l9 7.5M5.5 9.5V20h13V9.5',
		tasks: 'M3 4h18v16H3zM9 4v16M15 4v16',
		reminders: 'M3 12a9 9 0 1 0 9-9 9 9 0 0 0-9 9M12 7v5l4 2',
		agents:
			'M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M9.5 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8M17 4a4 4 0 0 1 0 7M17 15a5 5 0 0 1 4 5',
		projects: 'M3 5h7l2 2h9v13H3zM3 10h18',
		scheduled: 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4',
		plans: 'M5 3h14v18H5zM9 8h6M9 12h6M9 16h4',
		settings: 'M4 7h7m4 0h5M4 17h2m4 0h10M11 5h4v4h-4zM6 15h4v4H6z',
		vault: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
		more: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z'
	};
	const PAGES: HubPageLink[] = [
		{ id: 'home', label: 'Home' },
		{ id: 'tasks', label: 'Tasks' },
		{ id: 'reminders', label: 'Schedules' },
		{ id: 'agents', label: 'Agents' },
		{ id: 'projects', label: 'Projects' },
		{ id: 'scheduled', label: 'Scheduled' },
		{ id: 'plans', label: 'Plans' },
		{ id: 'settings', label: 'Settings' }
	];
	const TAB_IDS: HubPageId[] = ['home', 'tasks', 'reminders', 'agents'];
	const SCOPED_PAGES: HubPageId[] = ['home', 'tasks', 'reminders', 'agents'];
	const tabPages = PAGES.filter((page) => TAB_IDS.includes(page.id));
	const morePages = PAGES.filter((page) => !TAB_IDS.includes(page.id));
	/** Sidebar groups: the daily pages, then the work pages; Settings and Vault pin to the bottom. */
	const DAILY_IDS: HubPageId[] = ['home', 'tasks', 'reminders'];
	const WORK_IDS: HubPageId[] = ['agents', 'projects', 'scheduled', 'plans'];
	const dailyPages = PAGES.filter((page) => DAILY_IDS.includes(page.id));
	const workPages = PAGES.filter((page) => WORK_IDS.includes(page.id));

	const activeLabel = $derived(PAGES.find((page) => page.id === activePage)?.label ?? '');
	const scoped = $derived(!pageScope && SCOPED_PAGES.includes(activePage));
	const vaultPending = $derived(alerts.vaultPending ?? 0);

	// Badges and alerts always count both areas, so they do not change with the scope.
	function badgeFor(id: HubPageId): number {
		if (id === 'tasks') return alerts.needsYou;
		if (id === 'reminders') return alerts.remindersDue;
		return 0;
	}

	function navigate(page: HubPageId, event: Event): void {
		(event.currentTarget as HTMLElement).closest('details')?.removeAttribute('open');
		onNavigate(page);
	}

	function openVault(event: Event): void {
		(event.currentTarget as HTMLElement).closest('details')?.removeAttribute('open');
		onOpenVault?.();
	}
</script>

{#snippet icon(id: keyof typeof icons)}
	<hx-svg
		class="oh-icon"
		viewBox="0 0 24 24"
		width="19"
		height="19"
		fill="none"
		stroke="currentColor"
		stroke-width="1.65"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"><hx-svg-path d={icons[id]} /></hx-svg
	>
{/snippet}
{#snippet pageLink(page: HubPageLink)}
	<hx-button
		type="button"
		class="hs-nav-item"
		data-page={page.id}
		aria-current={activePage === page.id ? 'page' : undefined}
		onclick={(event: Event) => navigate(page.id, event)}
	>
		{@render icon(page.id)}<hx-span class="hs-nav-label">{page.label}</hx-span>
		{#if badgeFor(page.id) > 0}<hx-span class="hs-badge">{badgeFor(page.id)}</hx-span>{/if}
	</hx-button>
{/snippet}

{#snippet vaultAction()}
	<hx-button type="button" class="hs-nav-item" data-action="vault" onclick={openVault}>
		{@render icon('vault')}<hx-span class="hs-nav-label">Vault</hx-span>
		{#if vaultPending > 0}<hx-span class="hs-badge">{vaultPending}</hx-span>{/if}
	</hx-button>
{/snippet}

<hx-div class="hs-shell" data-page={activePage} data-scope={scope}>
	<hx-nav class="hs-sidebar" aria-label="Pages">
		<hx-div class="hs-brand"><BrandMark size={22} /> Harness Hub</hx-div>
		<hx-div class="hs-nav-group">
			<hx-span class="hs-nav-group-label" aria-hidden="true">Daily</hx-span>
			{#each dailyPages as page (page.id)}{@render pageLink(page)}{/each}
		</hx-div>
		<hx-div class="hs-nav-group">
			<hx-span class="hs-nav-group-label" aria-hidden="true">Work</hx-span>
			{#each workPages as page (page.id)}{@render pageLink(page)}{/each}
		</hx-div>
		<hx-div class="hs-nav-tail">
			{#each PAGES.filter((page) => page.id === 'settings') as page (page.id)}
				{@render pageLink(page)}
			{/each}
			{#if onOpenVault}{@render vaultAction()}{/if}
			{@render meter?.()}
		</hx-div>
	</hx-nav>

	<hx-div class="hs-main">
		<hx-header class="hs-topbar">
			<hx-div class="hs-alerts" role="region" aria-label="Alerts">
				{#if alerts.overloaded > 0}
					<hx-span class="hs-alert" data-kind="overloaded"
						>Laptop overloaded {alerts.overloaded}</hx-span
					>
				{/if}
				{#if alerts.needsYou > 0}
					<hx-span class="hs-alert" data-kind="needs-you">{alerts.needsYou} need you</hx-span>
				{/if}
				{#if alerts.remindersDue > 0}
					<hx-span class="hs-alert" data-kind="reminders"
						>{alerts.remindersDue}
						{alerts.remindersDue === 1 ? 'reminder' : 'reminders'} due</hx-span
					>
				{/if}
			</hx-div>
			{#if mockMode}
				<hx-span class="hs-mock" role="status" title="Simulated data: no real calls or charges"
					>MOCK</hx-span
				>
			{/if}
		</hx-header>

		<hx-div class="hs-page-head">
			<hx-h1 class="hs-page-title">{activeLabel}</hx-h1>
			<hx-div class="oq-phone">{@render meter?.()}</hx-div>
			{#if scoped}<HubScopeSwitch value={scope} onChange={onScopeChange} />{/if}
		</hx-div>

		<hx-div class="hs-content">
			{#if vaultError}<hx-p class="hs-vault-error" role="alert">{vaultError}</hx-p>{/if}
			{#if activePage === 'home' && home}
				{@render home()}
			{:else if activePage === 'home'}
				<HubHomeDashboard {scope} {tiles} {computers} {quota} />
			{:else}
				{@render children?.()}
			{/if}
		</hx-div>
	</hx-div>

	<hx-nav class="hs-tabbar" aria-label="Main tabs">
		{#each tabPages as page (page.id)}{@render pageLink(page)}{/each}
		<hx-details class="hs-more">
			<hx-summary class="hs-nav-item">
				{@render icon('more')}<hx-span class="hs-nav-label">More</hx-span>
				{#if onOpenVault && vaultPending > 0}<hx-span class="hs-badge">{vaultPending}</hx-span>{/if}
			</hx-summary>
			<hx-div class="hs-more-list">
				{#each morePages as page (page.id)}{@render pageLink(page)}{/each}
				{#if onOpenVault}{@render vaultAction()}{/if}
			</hx-div>
		</hx-details>
	</hx-nav>
</hx-div>
