<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import BrandMark from '$reports/components/shared-primitives/BrandMark.svelte';
	import { getContext, untrack, type ComponentProps, type Snippet } from 'svelte';
	import { previewLinkKey } from './AppWindow';
	import type { PreviewLink } from './AppWindow.types';
	import '$reports/lib/styles/hub-home/personal-shell.css';
	import '$reports/lib/styles/hub-home/personal-shell-scope.css';
	import '$reports/lib/styles/hub-home/personal-shell-responsive.css';
	import '$reports/lib/styles/hub-home/opus-shell.css';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
	import type {
		SearchOpenedItem,
		SearchResultItem
	} from '$reports/lib/projects-sessions/hub-home/SearchFactory.types';

	import QuotaMeter from './QuotaMeter.svelte';
	import HubHomeDashboard from './HubHomeDashboard.svelte';
	import HubQuickActions from './HubQuickActions.svelte';

	import SearchWindow from './SearchWindow.svelte';
	import { SearchShellState } from './SearchWindow.state.svelte';
	import type {
		SearchClient,
		SearchOpenHandlers,
		SearchNavigationTarget
	} from './SearchWindow.types';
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
		accountId,
		searchActions,
		searchFactory,
		searchOpen = false,
		onOpenSearchItem,
		children,
		account,
		publicOnly = false,
		browsers = false,
		computers,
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
		accountId?: string;
		searchActions?: Omit<SearchOpenHandlers, 'onNavigate' | 'onOpenVault' | 'onOpenItem'>;
		searchFactory?: SearchClient;
		searchOpen?: boolean;
		onOpenSearchItem?: (
			target: SearchNavigationTarget,
			item: SearchResultItem | SearchOpenedItem
		) => void;
		children?: Snippet;
		account?: { name?: string | null; open: () => void; meter: ComponentProps<typeof QuotaMeter> };
		publicOnly?: boolean;
		browsers?: boolean;
		computers?: Snippet;
		quota?: Snippet;
	} = $props();

	const searchHint = /Mac|iP/.test(globalThis.navigator?.platform ?? '') ? '⌘ K' : 'Ctrl K';
	const names = $derived(account?.name?.trim().split(/\s+/).filter(Boolean) ?? []);
	const initials = $derived(
		names
			.slice(0, 2)
			.map((word) => Array.from(word)[0])
			.join('')
			.toUpperCase()
	);
	type IconShape =
		| readonly ['p', string]
		| readonly ['r', number, number, number, number, number]
		| readonly ['c', number, number, number];
	const icons: Record<HubPageId | 'vault' | 'search' | 'more', readonly IconShape[]> = {
		home: [
			['p', 'M3 10.5 12 3l9 7.5'],
			['p', 'M5.5 9.5V20h13V9.5']
		],
		tasks: [
			['r', 3.5, 4.5, 5, 15, 1.2],
			['r', 9.5, 4.5, 5, 10.5, 1.2],
			['r', 15.5, 4.5, 5, 13, 1.2]
		],
		projects: [
			['p', 'M3.5 7.5a2 2 0 0 1 2-2h4.2l2 2.2h6.8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z']
		],
		agents: [
			['c', 9, 8.5, 3.2],
			['p', 'M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5'],
			['c', 16.8, 9.5, 2.3],
			['p', 'M16.5 14.3c2 .4 3.5 1.8 4 4.2']
		],
		browsers: [
			['r', 3, 4.5, 18, 15, 2.2],
			['p', 'M3 9h18M6 6.8h.01M8.5 6.8h.01']
		],
		computers: [
			['r', 5, 5, 14, 10, 1.6],
			['p', 'M2.5 18.500h19']
		],
		reminders: [
			['c', 12, 13, 7.2],
			['p', 'M12 9v4l2.6 1.8M4 6.5 6.8 4M20 6.5 17.2 4']
		],
		scheduled: [
			['r', 3, 5, 18, 16, 0],
			['p', 'M3 10h18M8 3v4M16 3v4']
		],
		plans: [
			['r', 4.5, 4.5, 15, 15, 1.5],
			['p', 'M8.5 9h7M8.5 12.5h7M8.5 16h4.5']
		],
		vault: [
			['r', 5, 10.5, 14, 9.5, 2],
			['p', 'M8 10.5V7.8a4 4 0 0 1 8 0v2.7'],
			['c', 12, 15.2, 1.2]
		],
		settings: [
			['p', 'M4 7h9M17 7h3M4 17h3M11 17h9'],
			['c', 15, 7, 2],
			['c', 9, 17, 2]
		],
		search: [
			['c', 11, 11, 6.5],
			['p', 'm16 16 4.2 4.2']
		],
		more: [
			['r', 4, 4, 6.5, 6.5, 1.5],
			['r', 13.5, 4, 6.5, 6.5, 1.5],
			['r', 4, 13.5, 6.5, 6.5, 1.5],
			['r', 13.5, 13.5, 6.5, 6.5, 1.5]
		]
	};
	const PAGES: HubPageLink[] = [
		{ id: 'home', label: 'Home' },
		{ id: 'tasks', label: 'Tasks' },
		{ id: 'projects', label: 'Projects' },
		{ id: 'agents', label: 'Agents' },
		{ id: 'computers', label: 'Computers' },
		{ id: 'browsers', label: 'Browsers' },
		{ id: 'reminders', label: 'Schedules' },
		{ id: 'plans', label: 'Plans' },
		{ id: 'vault', label: 'Vault' },
		{ id: 'settings', label: 'Settings' }
	];
	const TAB_IDS: HubPageId[] = ['home', 'tasks', 'projects', 'agents'];
	const link = getContext<PreviewLink | undefined>(previewLinkKey);
	let scroller = $state<HTMLElement>();
	let applied: number | undefined;
	$effect(() => {
		if (publicOnly || !link) return;
		const page = activePage;
		untrack(() => link.report({ page }));
	});
	$effect(() => {
		if (publicOnly) return;
		const motion = link?.motion;
		if (!motion) return;
		if ('page' in motion) {
			const target = PAGES.find((row) => row.id === motion.page);
			if (target)
				untrack(() => {
					if (target.id !== activePage) onNavigate(target.id);
				});
		} else if (scroller) {
			scroller.scrollTop = motion.scroll * (scroller.scrollHeight - scroller.clientHeight);
			applied = scroller.scrollTop;
		}
	});
	function reportScroll() {
		if (!scroller || !link) return;
		const { scrollHeight, clientHeight, scrollTop } = scroller;
		if (applied === scrollTop) {
			applied = undefined;
			return;
		}
		if (scrollHeight > clientHeight)
			link.report({ scroll: Math.max(0, Math.min(1, scrollTop / (scrollHeight - clientHeight))) });
	}
	const SCOPED_PAGES: HubPageId[] = ['tasks', 'reminders'];
	const tabPages = PAGES.filter((p) => TAB_IDS.includes(p.id));
	const available = $derived(PAGES.filter((p) => p.id !== 'browsers' || browsers));
	const morePages = $derived(available.filter(
		(p) => !TAB_IDS.includes(p.id) && p.id !== 'settings' && p.id !== 'vault'
	));
	const navPages = $derived(available.filter((p) => p.id !== 'settings' && p.id !== 'vault'));
	const settingsPages = PAGES.filter((p) => p.id === 'settings');
	const activeLabel = $derived(PAGES.find((p) => p.id === activePage)?.label ?? 'Schedules');
	const scoped = $derived(!pageScope && SCOPED_PAGES.includes(activePage));
	const vaultPending = $derived(alerts.vaultPending ?? 0);
	const moreActive = $derived(!TAB_IDS.includes(activePage));
	const moreBadge = $derived(alerts.remindersDue + (onOpenVault ? vaultPending : 0));
	const search = new SearchShellState({
		getFactory: () => searchFactory,
		getAccountId: () => accountId,
		getMockMode: () => mockMode,
		getInitialOpen: () => searchOpen,
		getCallbacks: () => ({
			...searchActions,
			onNavigate,
			onOpenVault,
			onOpenItem: onOpenSearchItem
		})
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

<svelte:window
	onkeydown={(event) => {
		if (!publicOnly) search.handleKeydown(event);
	}}
/>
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
		aria-hidden="true"
	>
		{#each icons[id] as s, i (i)}{#if s[0] === 'p'}<hx-svg-path
					d={s[1]}
				/>{:else if s[0] === 'r'}<hx-svg-rect
					x={s[1]}
					y={s[2]}
					width={s[3]}
					height={s[4]}
					rx={s[5]}
				/>{:else}<hx-svg-circle cx={s[1]} cy={s[2]} r={s[3]} />{/if}{/each}
	</hx-svg>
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
	<hx-button
		type="button"
		class="hs-nav-item"
		data-action="vault"
		aria-current={activePage === 'vault' ? 'page' : undefined}
		onclick={openVault}
	>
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
		{@render icon('search')}<hx-span class="hs-nav-label">Search</hx-span><hx-span
			class="hs-shortcut"
			aria-hidden="true">{searchHint}</hx-span
		>
	</hx-button>
{/snippet}
{#snippet meter()}
	{#if account}
		<QuotaMeter {...account.meter} />
		{#if initials}
			<hx-button
				class="oq-profile"
				type="button"
				aria-label={account.name + ', profile'}
				aria-haspopup="dialog"
				onclick={account.open}
			>
				<hx-span>{initials}</hx-span><hx-span class="oq-label">{names[0]}</hx-span>
			</hx-button>
		{/if}
	{/if}
{/snippet}
{#if publicOnly}
	<hx-div data-layout="AppShell" data-part="AppShell" data-page="signin" class="hs-public"
		>{@render children?.()}</hx-div
	>
{:else}
	<hx-div
		data-layout="AppShell"
		class="hs-shell"
		data-part="AppShell"
		data-harness-component="app-shell"
		data-page={activePage}
		data-scope={scope}
		data-selected-item={search.selectedItem?.id}
		data-selected-kind={search.selectedItem?.kind}
	>
		<hx-nav class="hs-sidebar" aria-label="Pages">
			<hx-div class="hs-brand"><BrandMark size={24} /> Harness Hub</hx-div>
			{@render searchAction()}
			<hx-div class="hs-nav-group">
				{#each navPages as page (page.id)}{@render pageLink(page)}{/each}
				{#if onOpenVault}{@render vaultAction()}{/if}
				{#each settingsPages as page (page.id)}{@render pageLink(page)}{/each}
			</hx-div>
			<hx-div class="hs-nav-tail">{@render meter()}</hx-div>
		</hx-nav>
		<hx-div class="hs-main" bind:this={scroller} onscroll={reportScroll}>
			<hx-div class="hs-content" data-layout-content>
				<HubQuickActions
					{searchAction}
					pageScope={pageScope || activePage === 'computers' || activePage === 'plans'}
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
				{#if vaultError}<hx-p class="hs-vault-error" role="alert">{vaultError}</hx-p>{/if}
				{#if activePage === 'home' && tiles.length}<HubHomeDashboard
						{scope}
						{tiles}
						{computers}
						{quota}
					/>
				{:else}{@render children?.()}
				{/if}
			</hx-div>
		</hx-div>
		<hx-nav class="hs-tabbar" aria-label="Main tabs">
			{#each tabPages as page (page.id)}{@render pageLink(page)}{/each}
			<hx-details class="hs-more">
				<hx-summary class="hs-nav-item" aria-current={moreActive ? 'page' : undefined}>
					{@render icon('more')}<hx-span class="hs-nav-label">More</hx-span>
					{#if moreBadge > 0}<hx-span class="hs-badge">{moreBadge}</hx-span>{/if}
				</hx-summary>
				<hx-div class="hs-more-list">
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
	</hx-div>
{/if}

<style>
	.hs-public {
		box-sizing: border-box;
		min-height: 100dvh;
		padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom)
			env(safe-area-inset-left);
	}
	@media (min-width: 980px) {
		:global(.hs-shell .hs-sidebar .hs-nav-item) {
			font-size: var(--hx-type-size-setting);
			padding: 0 var(--hx-space-11);
		}
		:global(.hs-shell .hs-sidebar .hs-nav-item[aria-label='Search everything']) {
			border: var(--hx-border-thin) solid var(--hx-color-border);
		}
	}
	:global(.hs-shell .oh-actions button[aria-label^='Notifications']) {
		background: var(--hx-color-selected);
		border-color: var(--hx-color-border-strong);
	}
	:global(.hs-shell .oh-actions button[aria-label^='Notifications'] svg) {
		width: 23px;
		height: 23px;
	}
	:global(.hs-shell .oh-actions button[aria-label^='Notifications'] span) {
		top: -4px;
		right: -3px;
		min-width: 21px;
		height: 21px;
		line-height: var(--hx-style-leading-badge);
		padding: 0 var(--hx-space-5);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-bold);
	}
</style>
