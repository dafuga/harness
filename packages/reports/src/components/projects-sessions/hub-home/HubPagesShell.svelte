<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_tdyzwbeokc -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import '$reports/lib/styles/hub-home/personal-shell.css';
	import '$reports/lib/styles/hub-home/personal-shell-scope.css';
	import '$reports/lib/styles/hub-home/personal-shell-responsive.css';
	import '../../shared-primitives/status/status.css';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';
	import type { HarnessIconName } from '../../../utils/explorer-ui/harnessIcons.types';
	import { attachHubNavHints, positionHubNavHint } from './attachHubNavHints';
	import HubHomeDashboard from './HubHomeDashboard.svelte';
	import HubScopeSwitch from './HubScopeSwitch.svelte';
	import type {
		HubDashboardWorkspace,
		HubDashboardTile,
		HubGlobalAlerts,
		HubPageId,
		HubPageLink
	} from './hubPagesShell.types';

	let {
		activePage,
		scope,
		alerts,
		mockMode = false,
		tiles = [],
		onNavigate,
		onScopeChange,
		onOpenVault,
		vaultError = '',
		children,
		computers,
		quota,
		lists,
		workspace,
		hidePageHead = false
	}: {
		activePage: HubPageId;
		scope: HubScope;
		alerts: HubGlobalAlerts;
		mockMode?: boolean;
		tiles?: HubDashboardTile[];
		onNavigate: (page: HubPageId) => void;
		onScopeChange: (next: HubScope) => void;
		onOpenVault?: () => void;
		vaultError?: string;
		children?: Snippet;
		computers?: Snippet;
		quota?: Snippet;
		lists?: Snippet;
		workspace?: HubDashboardWorkspace;
		hidePageHead?: boolean;
	} = $props();

	// Work and Personal are scopes, never pages: there is no Personal entry in the navigation.
	const PAGES: HubPageLink[] = [
		{ id: 'home', label: 'Home' },
		{ id: 'tasks', label: 'Tasks' },
		{ id: 'reminders', label: 'Reminders' },
		{ id: 'lists', label: 'Lists' },
		{ id: 'agents', label: 'Agents' },
		{ id: 'projects', label: 'Projects' },
		{ id: 'scheduled', label: 'Scheduled' },
		{ id: 'plans', label: 'Plans' },
		{ id: 'settings', label: 'Settings' }
	];
	const TAB_IDS: HubPageId[] = ['home', 'tasks', 'reminders', 'agents'];
	const SCOPED_PAGES: HubPageId[] = ['home', 'tasks', 'reminders', 'lists', 'agents'];
	const tabPages = PAGES.filter((page) => TAB_IDS.includes(page.id));
	const morePages = PAGES.filter((page) => !TAB_IDS.includes(page.id));

	const activeLabel = $derived(PAGES.find((page) => page.id === activePage)?.label ?? '');
	const scoped = $derived(SCOPED_PAGES.includes(activePage));
	const vaultPending = $derived(alerts.vaultPending ?? 0);
	const badgeId = $props.id();
	let hintControl = $state<HTMLElement | null>(null);
	let hintBubble = $state<HTMLSpanElement>();
	$effect(() => {
		if (hintControl && hintBubble) return positionHubNavHint(hintControl, hintBubble);
	});

	// Badges and alerts always count both areas, so they do not change with the scope.
	function badgeFor(id: HubPageId): number {
		if (id === 'tasks') return alerts.needsYou;
		if (id === 'reminders') return alerts.remindersDue;
		// Lists never carry a badge: due lists count under Reminders instead.
		return 0;
	}

	function navigate(page: HubPageId, event: Event): void {
		hintControl = null;
		(event.currentTarget as HTMLElement).closest('details')?.removeAttribute('open');
		onNavigate(page);
	}

	function openVault(event: Event): void {
		hintControl = null;
		(event.currentTarget as HTMLElement).closest('details')?.removeAttribute('open');
		onOpenVault?.();
	}
</script>

{#snippet navMark(icon: HarnessIconName, count: number)}
	<HarnessIcon name={icon} />
	{#if count > 0}<hx-span class="hs-badge" aria-hidden="true">{count}</hx-span>{/if}
{/snippet}

{#snippet pageLink(page: HubPageLink)}
	{@const badge = badgeFor(page.id)}
	<hx-button
		type="button"
		class="hs-nav-item"
		data-page={page.id}
		aria-label={page.label}
		aria-describedby={badge ? `${badgeId}-${page.id}` : undefined}
		aria-current={activePage === page.id ? 'page' : undefined}
		onclick={(event: Event) => navigate(page.id, event)}
	>
		{@render navMark(page.id === 'lists' ? 'list' : page.id, badge)}
	</hx-button>
{/snippet}

{#snippet vaultAction()}
	<hx-button
		type="button"
		class="hs-nav-item"
		data-action="vault"
		aria-label="Vault"
		aria-describedby={vaultPending ? `${badgeId}-vault` : undefined}
		onclick={openVault}>{@render navMark('shield', vaultPending)}</hx-button
	>
{/snippet}

<hx-div
	class="hs-shell"
	data-page={activePage}
	data-scope={scope}
	use:attachHubNavHints={(control) => (hintControl = control)}
>
	<hx-nav class="hs-sidebar" aria-label="Pages">
		<hx-div class="hs-brand">Harness Hub</hx-div>
		{#each PAGES as page (page.id)}{@render pageLink(page)}{/each}
		{#if onOpenVault}{@render vaultAction()}{/if}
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
					<hx-span class="hs-alert" data-kind="needs-you" id={`${badgeId}-tasks`}
						>{alerts.needsYou} need you</hx-span
					>
				{/if}
				{#if alerts.remindersDue > 0}
					<hx-span class="hs-alert" data-kind="reminders" id={`${badgeId}-reminders`}
						>{alerts.remindersDue} reminders due</hx-span
					>
				{/if}
			</hx-div>
			{#if mockMode}
				<hx-span class="hs-mock" role="status" title="Simulated data: no real calls or charges"
					>MOCK</hx-span
				>
			{/if}
		</hx-header>

		{#if !hidePageHead}
			<hx-div class="hs-page-head">
				<hx-h1 class="hs-page-title">{activeLabel}</hx-h1>
				{#if scoped}<HubScopeSwitch value={scope} onChange={onScopeChange} />{/if}
			</hx-div>
		{/if}

		<hx-div class="hs-content">
			{#if vaultError}<hx-p class="hs-vault-error" role="alert">{vaultError}</hx-p>{/if}
			{#if activePage === 'home'}
				<HubHomeDashboard {scope} {tiles} {computers} {quota} {lists} {workspace} />
			{:else}
				{@render children?.()}
			{/if}
		</hx-div>
	</hx-div>

	<!-- An open list takes the whole phone screen: its back arrow replaces the tabs. -->
	{#if !hidePageHead}
		<hx-nav class="hs-tabbar" aria-label="Main tabs">
			{#each tabPages as page (page.id)}{@render pageLink(page)}{/each}
			<hx-details class="hs-more">
				<hx-summary
					class="hs-nav-item"
					aria-label="More"
					data-current={morePages.some(({ id }) => id === activePage) || undefined}
					aria-describedby={onOpenVault && vaultPending ? `${badgeId}-vault` : undefined}
					>{@render navMark('more', onOpenVault ? vaultPending : 0)}</hx-summary
				>
				<hx-div class="hs-more-list">
					{#each morePages as page (page.id)}{@render pageLink(page)}{/each}
					{#if onOpenVault}{@render vaultAction()}{/if}
				</hx-div>
			</hx-details>
		</hx-nav>
	{/if}
	{#if onOpenVault && vaultPending}
		<hx-span hidden id={`${badgeId}-vault`}>{vaultPending} Vault requests pending</hx-span>
	{/if}
	{#if hintControl}
		<hx-span class="hx-tip hs-nav-hint" data-hs-nav-hint role="tooltip" bind:this={hintBubble}
			>{hintControl.getAttribute('aria-label')}</hx-span
		>
	{/if}
</hx-div>
