<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_p9wsmain01 -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import {
		readStoredScope,
		writeStoredScope
	} from '$reports/lib/projects-sessions/hub-home/hubScope';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
	import type { HomeChatReceipt } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import type { HomeView, OpenHomeSection, SendHomeChat } from './hubHomeView.types';
	import type { HubPageId } from './hubPagesShell.types';
	import HubCalendarPage from './HubCalendarPage.svelte';
	import HubHomeAgentsSection from './HubHomeAgentsSection.svelte';
	import HubHomeListsCard from './HubHomeListsCard.svelte';
	import HubPagesShell from './HubPagesShell.svelte';
	import HubListsSection from './HubListsSection.svelte';
	import HubPersonalAgentsView from './HubPersonalAgentsView.svelte';
	import HubPersonalBoardView from './HubPersonalBoardView.svelte';
	import HubPersonalChatOverlay from './HubPersonalChatOverlay.svelte';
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
	import type {
		PersonalWorkspaceActions,
		PersonalWorkspaceLists,
		PersonalWorkspaceSnapshot
	} from './hubPersonalWorkspace.types';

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
	}: {
		view: HomeView;
		personal?: PersonalWorkspaceSnapshot | null;
		lists?: PersonalWorkspaceLists | null;
		actions: PersonalWorkspaceActions;
		open: OpenHomeSection;
		send: SendHomeChat;
		receipt: (id: string) => Promise<HomeChatReceipt>;
		initialPage?: HubPageId;
		accountPanel?: Snippet;
		onOpenVault?: () => void;
		vaultPending?: number;
		vaultError?: string;
	} = $props();

	let chosenPage = $state<HubPageId | null>(null);
	const activePage = $derived(chosenPage ?? initialPage);
	const browserStorage = typeof localStorage !== 'undefined' ? localStorage : null;
	let scope = $state<HubScope>(readStoredScope(browserStorage, 'owner'));
	let chatAgentId = $state<string | null>(null);
	let detailAgentId = $state<string | null>(null);
	let openListId = $state<string | null>(null);

	$effect(() => {
		if (personal?.scope) scope = personal.scope;
	});

	const listsSnapshot = $derived(lists?.snapshot ?? null);
	const listsClock = $derived(listsNow(view, listsSnapshot));
	const alerts = $derived(buildGlobalAlerts(view, personal, listsSnapshot));
	const tiles = $derived(buildDashboardTiles(view, personal));
	const agents = $derived(mergedAgentSummaries(view, personal));
	const calendarEntries = $derived(mergedCalendarEntries(view, personal, listsSnapshot));
	const replyPairs = $derived(buildReplyPairs(personal));
	const chatAgent = $derived(agents.find((agent) => agent.id === chatAgentId) ?? null);
	const chatDrafts = $derived(
		(personal?.drafts ?? []).filter((draft) => draft.agentId === chatAgentId).map(toOutgoingDraft)
	);
	const chatMessages = $derived(
		(personal?.messages ?? []).filter((msg) => msg.agentId === chatAgentId)
	);
	const selectedDetail = $derived(
		detailAgentId ? buildAgentDetail(detailAgentId, view, personal) : null
	);
	const otherSection = $derived(
		activePage === 'scheduled' || activePage === 'plans' ? activePage : 'projects'
	);

	function changeScope(next: HubScope): void {
		scope = next;
		writeStoredScope(browserStorage, 'owner', next);
		void actions.setScope(next);
	}

	function navigate(page: HubPageId): void {
		chosenPage = page;
		if (page !== 'agents') detailAgentId = null;
		openListId = null;
	}

	/** Opens one list (or the index for null); opening it clears the agent's New marks. */
	function showList(listId: string | null): void {
		chatAgentId = null;
		chosenPage = 'lists';
		openListId = listId;
		if (listId) void lists?.actions.markSeen(listId);
	}

	/** Only due lists can be completed here; Done clears that list's due date and reminder. */
	async function completeReminder(id: string): Promise<void> {
		const listId = /^list-due-(.+)$/.exec(id)?.[1];
		if (listId) await lists?.actions.setDue(listId, null);
	}

	export function showWorkTasks(): void {
		if (scope === 'personal') scope = 'both';
		navigate('tasks');
	}

	function openAgentDetail(agentId: string): void {
		chatAgentId = null;
		chosenPage = 'agents';
		detailAgentId = agentId;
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
		onOpenChat: (id) => (chatAgentId = id)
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
			onOpenChat={(id) => (chatAgentId = id)}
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
			onOpenChat={(id) => (chatAgentId = id)}
			onSelectDetail={(id) => (detailAgentId = id)}
			onClearDetail={() => (detailAgentId = null)}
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
		onClose={() => (chatAgentId = null)}
		draftActions={{
			send: (version) => actions.sendDraft(version.id, version.revision),
			discard: (version) => actions.discardDraft(version.id, version.revision),
			edit: (version, fields) => actions.editDraft(version.id, version.revision, fields.body)
		}}
	/>
{/if}
