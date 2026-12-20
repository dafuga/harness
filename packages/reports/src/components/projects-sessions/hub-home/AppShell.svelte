<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import BrandMark from '$reports/components/shared-primitives/BrandMark.svelte';
	import type { Snippet } from 'svelte';
	import '$reports/lib/styles/hub-home/personal-shell.css';
	import '$reports/lib/styles/hub-home/personal-shell-scope.css';
	import '$reports/lib/styles/hub-home/personal-shell-responsive.css';
	import '$reports/lib/styles/hub-home/opus-shell.css';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
	import type { SearchOpenedItem, SearchResultItem } from '$reports/lib/projects-sessions/hub-home/SearchFactory.types';
	import DetailPanel from './DetailPanel.svelte';
	import HubHomeDashboard from './HubHomeDashboard.svelte';
	import HubQuickActions from './HubQuickActions.svelte';
	import PageHeader from './PageHeader.svelte';
	import { formatSearchRowMeta } from './SearchWindow';
	import SearchWindow from './SearchWindow.svelte';
	import { SearchShellState } from './SearchWindow.state.svelte';
	import type { SearchClient, SearchNavigationTarget } from './SearchWindow.types';
	import type { HubDashboardTile, HubGlobalAlerts, HubPageId, HubPageLink } from './hubPagesShell.types';

	let {
		activePage, scope, alerts, pageScope = false, mockMode = false, tiles = [],
		onNavigate, onScopeChange, onOpenVault, vaultError = '',
		accountId, searchFactory, searchOpen = false, onOpenSearchItem,
		children, home, computers, meter, quota
	}: {
		activePage: HubPageId; scope: HubScope; alerts: HubGlobalAlerts;
		pageScope?: boolean; mockMode?: boolean; tiles?: HubDashboardTile[];
		onNavigate: (page: HubPageId) => void; onScopeChange: (next: HubScope) => void;
		onOpenVault?: () => void; vaultError?: string; accountId?: string;
		searchFactory?: SearchClient; searchOpen?: boolean;
		onOpenSearchItem?: (target: SearchNavigationTarget, item: SearchResultItem | SearchOpenedItem) => void;
		children?: Snippet; home?: Snippet; computers?: Snippet; meter?: Snippet; quota?: Snippet;
	} = $props();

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
		search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm5 12 4.5 4.5',
		more: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z'
	};
	const PAGES: HubPageLink[] = [
		{ id: 'home', label: 'Home' }, { id: 'tasks', label: 'Tasks' },
		{ id: 'reminders', label: 'Schedules' }, { id: 'agents', label: 'Agents' },
		{ id: 'projects', label: 'Projects' }, { id: 'plans', label: 'Plans' },
		{ id: 'settings', label: 'Settings' }
	];
	const TAB_IDS: HubPageId[] = ['home', 'tasks', 'reminders', 'agents'];
	const tabPages = PAGES.filter((p) => TAB_IDS.includes(p.id));
	const morePages = PAGES.filter((p) => !TAB_IDS.includes(p.id) && p.id !== 'settings');
	const navPages = PAGES.filter((p) => p.id !== 'settings');
	const settingsPages = PAGES.filter((p) => p.id === 'settings');
	const activeLabel = $derived(PAGES.find((p) => p.id === activePage)?.label ?? 'Schedules');
	const scoped = $derived(!pageScope && TAB_IDS.includes(activePage));
	const vaultPending = $derived(alerts.vaultPending ?? 0);
	const search = new SearchShellState({
		getFactory: () => searchFactory,
		getAccountId: () => accountId,
		getMockMode: () => mockMode,
		getInitialOpen: () => searchOpen,
		getCallbacks: () => ({ onNavigate, onOpenVault, onOpenItem: onOpenSearchItem })
	});
	let prevAccountKey = $state<string | null>(null);
	$effect(() => {
		const nextKey = `${mockMode ? 'mock' : 'live'}:${accountId?.trim() ?? ''}`;
		if (prevAccountKey !== null && prevAccountKey !== nextKey) search.resetForAccount();
		prevAccountKey = nextKey;
	});
	const badgeFor = (id: HubPageId) =>
		id === 'tasks' ? alerts.needsYou : id === 'reminders' ? alerts.remindersDue : 0;
	const closeMenu = (event: Event) =>
		(event.currentTarget as HTMLElement).closest('details')?.removeAttribute('open');
	const navigate = (page: HubPageId, event: Event) => (closeMenu(event), onNavigate(page));
	const openVault = (event: Event) => (closeMenu(event), onOpenVault?.());
</script>

<svelte:window onkeydown={(event) => search.handleKeydown(event)} />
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
		onclick={(e: Event) => navigate(page.id, e)}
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
{#snippet searchAction()}
	<hx-button
		type="button"
		class="hs-nav-item"
		data-action="search"
		aria-label="Search everything"
		aria-keyshortcuts="Meta+K Control+K"
		onclick={(e: Event) => search.show(e.currentTarget)}
	>
		{@render icon('search')}<hx-span class="hs-nav-label">Search</hx-span>
	</hx-button>
{/snippet}
<hx-div
	class="hs-shell"
	data-harness-component="app-shell"
	data-page={activePage}
	data-scope={scope}
	data-selected-item={search.selectedItem?.id}
	data-selected-kind={search.selectedItem?.kind}
>
	<hx-nav class="hs-sidebar" aria-label="Pages">
		<hx-div class="hs-brand"><BrandMark size={22} /> Harness Hub</hx-div>
		<hx-div class="hs-nav-group">
			{@render searchAction()}
			{#each navPages as page (page.id)}{@render pageLink(page)}{/each}
			{#if onOpenVault}{@render vaultAction()}{/if}
			{#each settingsPages as page (page.id)}{@render pageLink(page)}{/each}
		</hx-div>
		<hx-div class="hs-nav-tail">{@render meter?.()}</hx-div>
	</hx-nav>
	<hx-div class="hs-main">
		<HubQuickActions
			{pageScope}
			title={activeLabel}
			{meter}
			{scope}
			{scoped}
			{alerts}
			{onScopeChange}
			{onNavigate}
			{onOpenVault}
			{mockMode}
		/>
		<hx-div class="hs-content">
			{#key activePage}<PageHeader title={activeLabel} composition={activePage} />{/key}
			{#if vaultError}<hx-p class="hs-vault-error" role="alert">{vaultError}</hx-p>{/if}
			{#if activePage === 'home' && home}{@render home()}
			{:else if activePage === 'home'}<HubHomeDashboard {scope} {tiles} {computers} {quota} />
			{:else}{@render children?.()}{/if}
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
				{@render searchAction()}
				{#each morePages as page (page.id)}{@render pageLink(page)}{/each}
				{#if onOpenVault}{@render vaultAction()}{/if}
				{#each settingsPages as page (page.id)}{@render pageLink(page)}{/each}
			</hx-div>
		</hx-details>
	</hx-nav>
	<SearchWindow
		open={search.open}
		text={search.text}
		kind={search.kind}
		resultsByKind={search.resultsByKind}
		openedLast={search.openedLast}
		loading={search.loading}
		offlineFallback={search.offlineFallback}
		indexBehind={search.indexBehind}
		returnFocusTo={search.returnFocusTo}
		onTextChange={(next) => void search.run(next, search.kind)}
		onKindPick={(next) => void search.run(search.text, next)}
		onResultOpen={(item) => search.openResult(item)}
		onClose={() => search.close()}
		onRetry={() => void search.run(search.text, search.kind)}
	/>
	{#if !onOpenSearchItem && search.selectedItem}
		<DetailPanel
			title={search.selectedItem.title}
			subtitle={formatSearchRowMeta(search.selectedItem)}
			kind={search.selectedItem.kind === 'parts' ? 'part' : search.selectedItem.kind === 'plans' ? 'plan' : search.selectedItem.kind === 'agents' ? 'agent' : search.selectedItem.kind === 'schedules' ? 'reminder' : search.selectedItem.kind === 'tasks' ? 'task' : undefined}
			returnFocusTo={search.returnFocusTo}
			onClose={() => (search.selectedItem = null)}
		>
			{#if search.selectedItem.kind !== 'vault' && search.selectedItem.snippet}
				<hx-p>{search.selectedItem.snippet}</hx-p>
			{/if}
		</DetailPanel>
	{/if}
</hx-div>
