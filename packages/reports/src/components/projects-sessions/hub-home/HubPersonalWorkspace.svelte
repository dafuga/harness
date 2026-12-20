<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_p9wsmain01 -->
<!-- @harness-uid u_mlqcgyt3o4 -->
<script lang="ts">
	import ProjectsPage from './ProjectsPage.svelte';
	import HomePage from './HomePage.svelte';
	import { linkedMaps } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	import PlansPage from './PlansPage.svelte';
	import SettingsPage from './SettingsPage.svelte';
	import {
		readTaskPreferences,
		saveTaskPreferences,
		type TaskPreferences
	} from '$reports/lib/projects-sessions/hub-home/SettingsFactory';
	import Modal from '$reports/components/Modal.svelte';
	import VaultPage from './VaultPage.svelte';
	import HubCalendarPage from './HubCalendarPage.svelte';
	import HubHomeAgentsSection from './HubHomeAgentsSection.svelte';
	import QuotaMeter from './QuotaMeter.svelte';
	import AppShell from './AppShell.svelte';
	import HubPersonalAgentsView from './HubPersonalAgentsView.svelte';
	import HubPersonalBoardView from './HubPersonalBoardView.svelte';
	import ChatWindow from './ChatWindow.svelte';
	import HubReplyDetail from './HubReplyDetail.svelte';

	import {
		hubPersonalWorkspaceNavigation,
		provideWorkspace
	} from './hubPersonalWorkspaceNavigation.svelte';
	import {
		buildAgentDetail,
		buildDashboardTiles,
		buildGlobalAlerts,
		buildReplyPairs,
		mergedAgentSummaries,
		mergedCalendarEntries
	} from './hubPersonalWorkspace';
	import type { PersonalWorkspaceProps } from './hubPersonalWorkspace.types';
	let {
		view,
		readProject,
		readExplorer,
		personal = null,
		actions,
		open,
		send,
		receipt,
		initialPage = 'home',
		accountName,
		accountId,
		accountPanel,
		settingsPanel,
		onOpenVault,
		vaultPending: providerCount,
		vaultError = '',
		pageHeaders = [],
		pageOverrides
	}: PersonalWorkspaceProps = $props();

	const {
		state: navigation,
		changeScope,
		navigate,
		searchActions,
		openAgentDetail
	} = hubPersonalWorkspaceNavigation(
		() => (personal?.mock ? personal.scope : undefined),
		(next) => actions.setScope(next),
		() => accountId
	);
	let preferences = $state<TaskPreferences>({ split: true, layout: 'board' });
	let saved = $state(true);
	$effect(() => {
		preferences = readTaskPreferences(accountId);
		saved = true;
	});
	function change(next: TaskPreferences) {
		preferences = next;
		saved = saveTaskPreferences(accountId, next);
		return saved;
	}
	provideWorkspace({ target: () => navigation.target, navigate, change });
	let profileOpen = $state(false);
	const names = $derived(accountName?.trim().split(/\s+/).filter(Boolean) ?? []);
	const initials = $derived(
		names
			.slice(0, 2)
			.map((word) => Array.from(word)[0])
			.join('')
			.toUpperCase()
	);
	const activePage = $derived(navigation.chosenPage ?? initialPage);
	const scope = $derived(navigation.scope);
	// The original work board mounts its own Chief of Staff dialog.
	const boardHostsChat = $derived(
		activePage === 'tasks' &&
			!pageOverrides?.tasks &&
			scope !== 'personal' &&
			(view.owner || view.linkedComputers > 0)
	);
	// Only the Vault provider can confirm an empty queue.
	const vaultPending = $derived(
		view.owner === true &&
			providerCount !== undefined &&
			Number.isSafeInteger(providerCount) &&
			providerCount >= 0
			? providerCount
			: undefined
	);
	const alerts = $derived(buildGlobalAlerts(view, personal));
	const tiles = $derived(buildDashboardTiles(view, personal));
	const agents = $derived(mergedAgentSummaries(view, personal));
	const calendarEntries = $derived(mergedCalendarEntries(view, personal));
	const replyPairs = $derived(buildReplyPairs(personal));
	/** The web Vault is a status page; the Mac app hands off to the paired iPhone instead. */
	const maps = $derived(linkedMaps(view.computers?.snapshot?.liveOverview));
	const openVault = $derived(onOpenVault ?? (() => (navigation.vaultOpen = true)));
	const chatAgent = $derived(agents.find((agent) => agent.id === navigation.chatAgentId) ?? null);
	const selectedDetail = $derived(
		navigation.detailAgentId ? buildAgentDetail(navigation.detailAgentId, view, personal) : null
	);
	const homeReplyPair = $derived(
		replyPairs.find((pair) => pair.task.id === navigation.homeReplyId) ?? null
	);

	export function showWorkTasks(): void {
		if (scope === 'personal') navigation.scope = 'both';
		navigate('tasks');
	}
</script>

<AppShell
	{accountId}
	pageScope={pageHeaders.includes(activePage) && Boolean(pageOverrides?.[activePage])}
	{activePage}
	{scope}
	alerts={(vaultPending ?? 0) > 0 ? { ...alerts, vaultPending } : alerts}
	mockMode={Boolean(personal?.mock)}
	{tiles}
	searchActions={{
		...searchActions,
		openPlan: (id) => {
			navigate('plans');
			open('plans', id);
		}
	}}
	onNavigate={navigate}
	onScopeChange={changeScope}
	onOpenVault={openVault}
	{vaultError}
>
	{#snippet meter()}<QuotaMeter
			quota={view.quotaConnected ? view.quota : null}
			disconnected={view.owner && !view.native && !view.quotaConnected && view.quota?.length === 0}
			now={view.now}
		/>
		{#if initials}
			<hx-button
				class="oq-profile"
				type="button"
				aria-label={accountName + ', profile'}
				aria-haspopup="dialog"
				onclick={() => (profileOpen = true)}
			>
				<hx-span>{initials}</hx-span><hx-span class="oq-label">{names[0]}</hx-span>
			</hx-button>
		{/if}
	{/snippet}
	{#snippet home()}
		<HomePage
			firstName={names[0]}
			{view}
			{personal}
			{scope}
			{navigate}
			{openVault}
			{vaultPending}
			openReply={(id) => (navigation.homeReplyId = id)}
		/>
	{/snippet}
	{#if pageOverrides?.[activePage]}
		{@render pageOverrides[activePage]?.({ scope, preferences })}
	{:else if activePage === 'tasks'}
		<HubPersonalBoardView
			{view}
			{scope}
			{replyPairs}
			{open}
			{send}
			{receipt}
			onOpenChat={(id) => (navigation.chatAgentId = id)}
			{actions}
		/>
	{:else if activePage === 'reminders'}
		<HubCalendarPage
			entries={calendarEntries}
			{scope}
			now={view.now}
			onCreateReminder={actions.createReminder}
		/>
	{:else if activePage === 'agents'}
		<HubPersonalAgentsView
			{maps}
			live={view.agents}
			canAdd={Boolean(personal)}
			openWork={(id) => open('agents', id)}
			{agents}
			{scope}
			{selectedDetail}
			onOpenChat={(id) => (navigation.chatAgentId = id)}
			onSelectDetail={(id) => (navigation.detailAgentId = id)}
			onClearDetail={() => (navigation.detailAgentId = null)}
			{actions}
		/>
	{:else if activePage === 'projects'}
		{#key accountId}<ProjectsPage {view} {readProject} {readExplorer} />{/key}
	{:else if activePage === 'plans'}
		<PlansPage {maps} plans={view.plans} agents={view.agents} open={(id) => open('plans', id)} />
	{:else if activePage === 'settings'}
		<SettingsPage {preferences} {saved} {change} {settingsPanel} {accountPanel} />
	{:else if activePage !== 'home'}
		<hx-section class="hp-section">
			<hx-button type="button" class="hp-secondary-btn" onclick={() => open('scheduled')}
				>Open {activePage}</hx-button
			>
		</hx-section>
	{/if}
</AppShell>

{#if view.agents && !boardHostsChat}
	<HubHomeAgentsSection agents={view.agents} {view} {open} {send} {receipt} cards={false} />
{/if}

{#if homeReplyPair}
	<hx-div class="hp-reply-drawer" role="dialog" aria-label="Reply task detail">
		<hx-div class="hp-reply-drawer-sheet">
			<HubReplyDetail
				task={homeReplyPair.task}
				draft={homeReplyPair.draft}
				{scope}
				onEdit={(version, body) => actions.editDraft(version.id, version.revision, body)}
				onSend={(version) => actions.sendDraft(version.id, version.revision)}
				onDiscard={(version) => actions.discardDraft(version.id, version.revision)}
				onOpenChat={(agentId) => {
					navigation.homeReplyId = null;
					navigation.chatAgentId = agentId;
				}}
				onClose={() => (navigation.homeReplyId = null)}
			/>
		</hx-div>
	</hx-div>
{/if}

{#if chatAgent}
	<ChatWindow
		agent={chatAgent}
		{agents}
		{scope}
		{view}
		{actions}
		{personal}
		{send}
		{receipt}
		onOpenDetail={openAgentDetail}
		onSwitch={(id) => (navigation.chatAgentId = id)}
		onClose={() => (navigation.chatAgentId = null)}
	/>
{/if}

<Modal isOpen={profileOpen} title="Profile" variant="text" onClose={() => (profileOpen = false)}>
	{#if profileOpen}{@render accountPanel?.()}{/if}
</Modal>

<Modal
	isOpen={navigation.vaultOpen}
	title="Vault"
	variant="section"
	onClose={() => (navigation.vaultOpen = false)}
>
	<VaultPage pending={vaultPending} open={onOpenVault} />
</Modal>
