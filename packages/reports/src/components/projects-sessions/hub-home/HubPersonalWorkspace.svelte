<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_mlqcgyt3o4 -->
<script lang="ts">
	import type { HubPageId } from './hubPagesShell.types';
	import HubCalendarPage from './HubCalendarPage.svelte';
	import HubHomeAgentsSection from './HubHomeAgentsSection.svelte';
	import HubHomeListsCard from './HubHomeListsCard.svelte';
	import HubPagesShell from './HubPagesShell.svelte';
	import HubListsSection from './HubListsSection.svelte';
	import HubPersonalAgentsView from './HubPersonalAgentsView.svelte';
	import HubPersonalBoardView from './HubPersonalBoardView.svelte';
	import HubPersonalChatOverlay from './HubPersonalChatOverlay.svelte';
	import { hubPersonalWorkspaceNavigation } from './hubPersonalWorkspaceNavigation.svelte';
	import {
		buildAgentDetail,
		buildDashboardTiles,
		buildGlobalAlerts,
		buildReplyPairs,
		listsNow,
		mergedAgentSummaries,
		mergedCalendarEntries,
		toOutgoingDraft
	} from './hubPersonalWorkspace';
	import type { PersonalWorkspaceProps } from './hubPersonalWorkspace.types';
	let {
		view,
		personal = null,
		lists = null,
		actions,
		open,
		send,
		receipt,
		initialPage = 'home',
		accountPanel,
		onOpenVault,
		vaultPending = 0,
		vaultError = ''
	}: PersonalWorkspaceProps = $props();

	const { state, changeScope, navigate: navigatePage, openAgentDetail } =
		hubPersonalWorkspaceNavigation(
			() => personal?.scope,
			(next) => actions.setScope(next)
		);
	let openListId = $state<string | null>(null);
	const activePage = $derived(state.chosenPage ?? initialPage);
	const scope = $derived(state.scope);
	const listsSnapshot = $derived(lists?.snapshot ?? null);
	const listsClock = $derived(listsNow(view, listsSnapshot));
	const alerts = $derived(buildGlobalAlerts(view, personal, listsSnapshot));
	const tiles = $derived(buildDashboardTiles(view, personal));
	const agents = $derived(mergedAgentSummaries(view, personal));
	const calendarEntries = $derived(mergedCalendarEntries(view, personal, listsSnapshot));
	const replyPairs = $derived(buildReplyPairs(personal));
	const chatAgent = $derived(agents.find((agent) => agent.id === state.chatAgentId) ?? null);
	const chatDrafts = $derived(
		(personal?.drafts ?? []).filter((draft) => draft.agentId === state.chatAgentId).map(toOutgoingDraft)
	);
	const chatMessages = $derived(
		(personal?.messages ?? []).filter((msg) => msg.agentId === state.chatAgentId)
	);
	const selectedDetail = $derived(
		state.detailAgentId ? buildAgentDetail(state.detailAgentId, view, personal) : null
	);
	const otherSection = $derived(
		activePage === 'scheduled' || activePage === 'plans' ? activePage : 'projects'
	);

	function navigate(page: HubPageId): void {
		navigatePage(page);
		openListId = null;
	}

	/** Opens one list (or the index for null); opening it clears the agent's New marks. */
	function showList(listId: string | null): void {
		state.chatAgentId = null;
		state.chosenPage = 'lists';
		openListId = listId;
		if (listId) void lists?.actions.markSeen(listId);
	}

	/** Only due lists can be completed here; Done clears that list's due date and reminder. */
	async function completeReminder(id: string): Promise<void> {
		const listId = /^list-due-(.+)$/.exec(id)?.[1];
		if (listId) await lists?.actions.setDue(listId, null);
	}

	export function showWorkTasks(): void {
		if (scope === 'personal') state.scope = 'both';
		navigate('tasks');
	}
</script>

{#snippet homeLists()}
	<HubHomeListsCard
		lists={listsSnapshot?.lists ?? []}
		{scope}
		nowMs={listsClock}
		onOpenList={showList}
		onOpenAllLists={() => showList(null)}
	/>
{/snippet}

<HubPagesShell
	{activePage}
	{scope}
	alerts={vaultPending > 0 ? { ...alerts, vaultPending } : alerts}
	mockMode={Boolean(personal?.mock || listsSnapshot?.mock)}
	hidePageHead={activePage === 'lists' && openListId !== null}
	lists={lists ? homeLists : undefined}
	workspace={{
		view,
		pairs: replyPairs,
		actions,
		onOpenTasks: () => navigate('tasks'),
		onOpenChat: (id) => (state.chatAgentId = id)
	}}
	{tiles}
	onNavigate={navigate}
	onScopeChange={changeScope}
	{onOpenVault}
	{vaultError}
>
	{#if activePage === 'tasks'}
		<HubPersonalBoardView
			{view}
			{scope}
			{replyPairs}
			{open}
			{send}
			{receipt}
			onOpenChat={(id) => (state.chatAgentId = id)}
			{actions}
		/>
	{:else if activePage === 'reminders'}
		<HubCalendarPage
			onCompleteReminder={lists ? completeReminder : undefined}
			entries={calendarEntries}
			{scope}
			now={view.now}
			onCreateReminder={actions.createReminder}
		/>
	{:else if activePage === 'lists' && lists}
		<HubListsSection
			{lists}
			{scope}
			nowMs={listsClock}
			{agents}
			{openListId}
			onOpenList={showList}
			onSwitchScope={changeScope}
		/>
	{:else if activePage === 'agents'}
		<HubPersonalAgentsView
			{agents}
			{scope}
			{selectedDetail}
			onOpenChat={(id) => (state.chatAgentId = id)}
			onSelectDetail={(id) => (state.detailAgentId = id)}
			onClearDetail={() => (state.detailAgentId = null)}
			{actions}
		/>
	{:else if activePage === 'settings'}
		<hx-section class="hp-section">{@render accountPanel?.()}</hx-section>
	{:else if activePage !== 'home'}
		<hx-section class="hp-section">
			<hx-button type="button" class="hp-secondary-btn" onclick={() => open(otherSection)}
				>Open {activePage}</hx-button
			>
		</hx-section>
	{/if}
</HubPagesShell>

{#if !view.native && view.agents && (activePage !== 'tasks' || scope === 'personal')}
	<HubHomeAgentsSection agents={view.agents} {view} {open} {send} {receipt} cards={false} />
{/if}


{#if chatAgent}
	<HubPersonalChatOverlay
		agent={chatAgent}
		{lists}
		onOpenList={showList}
		drafts={chatDrafts}
		chess={personal?.chess ?? null}
		messages={chatMessages}
		onSendMessage={(agentId, text) => actions.sendChat(agentId, text)}
		onOpenDetail={openAgentDetail}
		onClose={() => (state.chatAgentId = null)}
		draftActions={{
			send: (version) => actions.sendDraft(version.id, version.revision),
			discard: (version) => actions.discardDraft(version.id, version.revision),
			edit: (version, fields) => actions.editDraft(version.id, version.revision, fields.body)
		}}
	/>
{/if}
