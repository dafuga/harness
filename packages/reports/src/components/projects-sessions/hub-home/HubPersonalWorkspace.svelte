<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_p9wsmain01 -->
<script lang="ts">
	import { tick, type Snippet } from 'svelte';
	import {
		filterByScope,
		readStoredScope,
		writeStoredScope
	} from '$reports/lib/projects-sessions/hub-home/hubScope';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
	import type { HomeChatReceipt } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import type { HomeView, OpenHomeSection, SendHomeChat } from './hubHomeView.types';
	import type { HubPageId } from './hubPagesShell.types';
	import HubCalendarPage from './HubCalendarPage.svelte';
	import HubHomeBoardStrip from './HubHomeBoardStrip.svelte';
	import { askKey, homeCosChat } from './hubHomeChatContext.svelte';
	import HubHomeUsage from './HubHomeUsage.svelte';
	import HubPagesShell from './HubPagesShell.svelte';
	import HubPersonalAgentsView from './HubPersonalAgentsView.svelte';
	import HubPersonalBoardView from './HubPersonalBoardView.svelte';
	import HubPersonalChatOverlay from './HubPersonalChatOverlay.svelte';
	import HubReplyDetail from './HubReplyDetail.svelte';
	import HubReplyListCard from './HubReplyListCard.svelte';
	import {
		buildAgentDetail,
		buildDashboardTiles,
		buildGlobalAlerts,
		buildReplyPairs,
		mergedAgentSummaries,
		mergedCalendarEntries,
		toOutgoingDraft
	} from './hubPersonalWorkspace';
	import type {
		PersonalWorkspaceActions,
		PersonalWorkspaceSnapshot
	} from './hubPersonalWorkspace.types';

	let {
		view,
		personal = null,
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
	let taskColumn = $state<'progress' | 'needs'>();
	const chat = homeCosChat();
	const openAsks = $derived(
		view.openAsks.filter((ask) => !chat?.answers.get(askKey(ask))?.dismissed)
	);
	const browserStorage = typeof localStorage !== 'undefined' ? localStorage : null;
	let scope = $state<HubScope>(readStoredScope(browserStorage, 'owner'));
	let chatAgentId = $state<string | null>(null);
	let detailAgentId = $state<string | null>(null);
	let homeReplyId = $state<string | null>(null);

	$effect(() => {
		if (personal?.scope) scope = personal.scope;
	});

	const alerts = $derived(buildGlobalAlerts(view, personal));
	const tiles = $derived(buildDashboardTiles(view, personal));
	const agents = $derived(mergedAgentSummaries(view, personal));
	const calendarEntries = $derived(mergedCalendarEntries(view, personal));
	const replyPairs = $derived(buildReplyPairs(personal));
	const scopedReplies = $derived(
		filterByScope(replyPairs, scope, (pair) => pair.area).filter(
			(pair) => pair.draft.status === 'draft'
		)
	);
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
	const homeReplyPair = $derived(replyPairs.find((pair) => pair.task.id === homeReplyId) ?? null);

	function changeScope(next: HubScope): void {
		scope = next;
		writeStoredScope(browserStorage, 'owner', next);
		void actions.setScope(next);
	}

	function navigate(page: HubPageId): void {
		taskColumn = undefined;
		chosenPage = page;
		if (page !== 'agents') detailAgentId = null;
	}

	async function showTaskColumn(column: 'progress' | 'needs') {
		if (scope === 'personal') changeScope('both');
		navigate('tasks');
		taskColumn = column;
		await tick();
		document.getElementById(`hb-column-${column}`)?.focus();
	}

	function openAgentDetail(agentId: string): void {
		chatAgentId = null;
		chosenPage = 'agents';
		detailAgentId = agentId;
	}
</script>

<HubPagesShell
	{activePage}
	{scope}
	alerts={vaultPending > 0 ? { ...alerts, vaultPending } : alerts}
	mockMode={Boolean(personal?.mock)}
	{tiles}
	onNavigate={navigate}
	onScopeChange={changeScope}
	{onOpenVault}
	{vaultError}
>
	{#snippet summary()}
		<HubHomeBoardStrip
			view={{ ...view, openAsks }}
			live={view.computers?.snapshot?.liveOverview}
			{open}
			showColumn={showTaskColumn}
		/>
	{/snippet}

	{#snippet computers()}
		{#if scopedReplies.length}
			<hx-section class="hp-section" aria-label="Needs you">
				<hx-div class="hp-section-head">
					<hx-h2 class="hp-section-title">Needs you</hx-h2>
					<hx-button type="button" class="hp-secondary-btn" onclick={() => navigate('tasks')}
						>Open Tasks</hx-button
					>
				</hx-div>
				<hx-ul class="hp-reply-list" aria-label="Needs you items">
					{#each scopedReplies as pair (pair.task.id)}
						<HubReplyListCard
							task={pair.task}
							draft={pair.draft}
							{scope}
							open={(task) => (homeReplyId = task.id)}
							send={(version) => actions.sendDraft(version.id, version.revision)}
						/>
					{/each}
				</hx-ul>
			</hx-section>
		{/if}
		<hx-p class="hp-section-meta">
			{view.linkedComputers
				? `${view.linkedComputers} linked computer${view.linkedComputers === 1 ? '' : 's'} shared across Work and Personal.`
				: 'Computers are shared across Work and Personal.'}
		</hx-p>
	{/snippet}

	{#snippet quota()}
		{#if view.quotaUsage}<HubHomeUsage {view} />{/if}
	{/snippet}

	{#if activePage === 'tasks'}
		<HubPersonalBoardView
			{view}
			{scope}
			{replyPairs}
			{open}
			{send}
			{receipt}
			initialColumn={taskColumn}
			onOpenChat={(id) => (chatAgentId = id)}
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
			<hx-button
				type="button"
				class="hp-secondary-btn"
				onclick={() =>
					open(
						activePage === 'projects' || activePage === 'scheduled' || activePage === 'plans'
							? activePage
							: 'projects'
					)}>Open {activePage}</hx-button
			>
		</hx-section>
	{/if}
</HubPagesShell>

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
					homeReplyId = null;
					chatAgentId = agentId;
				}}
				onClose={() => (homeReplyId = null)}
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
		onClose={() => (chatAgentId = null)}
		draftActions={{
			send: (version) => actions.sendDraft(version.id, version.revision),
			discard: (version) => actions.discardDraft(version.id, version.revision),
			edit: (version, fields) => actions.editDraft(version.id, version.revision, fields.body)
		}}
	/>
{/if}
