<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_p9wsmain01 -->
<!-- @harness-uid u_mlqcgyt3o4 -->
<script lang="ts">
	import ProjectsPage from './ProjectsPage.svelte';
	import HomePage from './HomePage.svelte';
	import PlansPage from './PlansPage.svelte';
	import SettingsPage from './SettingsPage.svelte';
	import {
		readTaskPreferences,
		saveTaskPreferences,
		type TaskPreferences
	} from '$reports/lib/projects-sessions/hub-home/SettingsFactory';
	import Modal from '$reports/components/Modal.svelte';
	import EmptyState from '$reports/components/explorer-ui/explorer-kit/EmptyState.svelte';
	import HubCalendarPage from './HubCalendarPage.svelte';
	import HubHomeAgentsSection from './HubHomeAgentsSection.svelte';
	import QuotaMeter from './QuotaMeter.svelte';
	import HubHomeQuota from './HubHomeQuota.svelte';
	import HubHomeUsage from './HubHomeUsage.svelte';
	import HubPagesShell from './HubPagesShell.svelte';
	import HubPersonalAgentsView from './HubPersonalAgentsView.svelte';
	import HubPersonalBoardView from './HubPersonalBoardView.svelte';
	import HubPersonalChatOverlay from './HubPersonalChatOverlay.svelte';
	import HubReplyDetail from './HubReplyDetail.svelte';

	import { hubPersonalWorkspaceNavigation } from './hubPersonalWorkspaceNavigation.svelte';
	import {
		buildAgentDetail,
		buildDashboardTiles,
		buildGlobalAlerts,
		buildReplyPairs,
		mergedAgentSummaries,
		mergedCalendarEntries,
		toOutgoingDraft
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
		vaultPending,
		vaultError = '',
		pageOverrides
	}: PersonalWorkspaceProps = $props();

	const {
		state: navigation,
		changeScope,
		navigate,
		openAgentDetail
	} = hubPersonalWorkspaceNavigation(
		() => personal?.scope,
		(next) => actions.setScope(next)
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
	}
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
	const alerts = $derived(buildGlobalAlerts(view, personal));
	const tiles = $derived(buildDashboardTiles(view, personal));
	const agents = $derived(mergedAgentSummaries(view, personal));
	const calendarEntries = $derived(mergedCalendarEntries(view, personal));
	const replyPairs = $derived(buildReplyPairs(personal));
	/** The web Vault is a status page; the Mac app hands off to the paired iPhone instead. */
	const openVault = $derived(onOpenVault ?? (() => (navigation.vaultOpen = true)));
	const chatAgent = $derived(agents.find((agent) => agent.id === navigation.chatAgentId) ?? null);
	const chatDrafts = $derived(
		(personal?.drafts ?? [])
			.filter((draft) => draft.agentId === navigation.chatAgentId)
			.map(toOutgoingDraft)
	);
	const chatMessages = $derived(
		(personal?.messages ?? []).filter((msg) => msg.agentId === navigation.chatAgentId)
	);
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

<HubPagesShell
	pageScope={activePage === 'tasks' && Boolean(pageOverrides?.tasks)}
	{activePage}
	{scope}
	alerts={(vaultPending ?? 0) > 0 ? { ...alerts, vaultPending } : alerts}
	mockMode={Boolean(personal?.mock)}
	{tiles}
	onNavigate={navigate}
	onScopeChange={changeScope}
	onOpenVault={openVault}
	{vaultError}
>
	{#snippet meter()}<QuotaMeter quota={view.quotaConnected ? view.quota : null} now={view.now} />
		{#if initials}
			<hx-button
				class="oq-profile"
				type="button"
				aria-label={accountName + ', profile'}
				onclick={() => navigate('settings')}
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
		{#key accountId}<ProjectsPage
				{view}
				{readProject}
				{readExplorer}
				overview={() => open('projects')}
			/>{/key}
	{:else if activePage === 'plans'}
		<PlansPage plans={view.plans} agents={view.agents} open={(id) => open('plans', id)} />
	{:else if activePage === 'settings'}
		<SettingsPage {preferences} {saved} {change} {settingsPanel} {accountPanel}>
			{#if view.quotaUsage}<HubHomeUsage {view} />{/if}
			{#if view.quota?.length}<HubHomeQuota
					quota={view.quota}
					now={view.now}
					connected={view.quotaConnected}
					reload={() => {}}
				/>{/if}
		</SettingsPage>
	{:else if activePage !== 'home'}
		<hx-section class="hp-section">
			<hx-button type="button" class="hp-secondary-btn" onclick={() => open('scheduled')}
				>Open {activePage}</hx-button
			>
		</hx-section>
	{/if}
</HubPagesShell>

{#if !view.native && view.agents && (activePage !== 'tasks' || scope === 'personal')}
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
	<HubPersonalChatOverlay
		agent={chatAgent}
		drafts={chatDrafts}
		chess={personal?.chess ?? null}
		messages={chatMessages}
		onSendMessage={(agentId, text) => actions.sendChat(agentId, text)}
		onOpenDetail={openAgentDetail}
		onClose={() => (navigation.chatAgentId = null)}
		draftActions={{
			send: (version) => actions.sendDraft(version.id, version.revision),
			discard: (version) => actions.discardDraft(version.id, version.revision),
			edit: (version, fields) => actions.editDraft(version.id, version.revision, fields.body)
		}}
	/>
{/if}

<Modal
	isOpen={navigation.vaultOpen}
	title="Vault"
	variant="section"
	onClose={() => (navigation.vaultOpen = false)}
>
	<hx-div class="hp-vault">
		<hx-div class="hp-vault-tiles">
			<hx-div class="hp-vault-tile">
				<hx-span class="hp-vault-tile-label">Waiting requests</hx-span>
				<hx-span class="hp-vault-tile-count">{vaultPending ?? '—'}</hx-span>
			</hx-div>
		</hx-div>
		{#if vaultPending}
			<hx-p class="hp-vault-text">
				Requests waiting for approval appear here and on your paired iPhone. Approve or deny each
				one where it appears; secrets are never shown on the web.
			</hx-p>
		{:else}
			<EmptyState as="div" className="hp-vault-empty">
				<hx-p class="hp-vault-empty-title">Nothing is waiting</hx-p>
				<hx-p class="hp-vault-text">
					When an app asks to use a login, the request appears here. Logins themselves live in
					Harness on your paired iPhone.
				</hx-p>
			</EmptyState>
		{/if}
	</hx-div>
</Modal>
