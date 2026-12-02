<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_p9wsmain01 -->
<!-- @harness-uid u_mlqcgyt3o4 -->
<script lang="ts">
	import {
		filterByScope,
		readStoredScope,
		writeStoredScope
	} from '$reports/lib/projects-sessions/hub-home/hubScope';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
	import type { HubPageId } from './hubPagesShell.types';
	import HubCalendarPage from './HubCalendarPage.svelte';
	import HubHomeAgentsSection from './HubHomeAgentsSection.svelte';
	import HubHomeQuota from './HubHomeQuota.svelte';
	import HubHomeUsage from './HubHomeUsage.svelte';
	import HubPagesShell from './HubPagesShell.svelte';
	import HubPersonalAgentsView from './HubPersonalAgentsView.svelte';
	import HubPersonalBoardView from './HubPersonalBoardView.svelte';
	import HubPersonalChatOverlay from './HubPersonalChatOverlay.svelte';
	import HubReplyDetail from './HubReplyDetail.svelte';
	import HubPersonalNeedsYou from './HubPersonalNeedsYou.svelte';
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
	}: PersonalWorkspaceProps = $props();

	let chosenPage = $state<HubPageId | null>(null);
	const activePage = $derived(chosenPage ?? initialPage);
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
		chosenPage = page;
		if (page !== 'agents') detailAgentId = null;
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
	{#snippet computers()}
		<HubPersonalNeedsYou
			linkedComputers={view.linkedComputers}
			{scopedReplies}
			{scope}
			openTasks={() => navigate('tasks')}
			openReply={(task) => (homeReplyId = task.id)}
			sendReply={(version) => actions.sendDraft(version.id, version.revision)}
		/>
	{/snippet}

	{#snippet quota()}
		{#if view.quotaUsage}<HubHomeUsage {view} />{/if}
		{#if view.quota?.length}<HubHomeQuota
				quota={view.quota}
				now={view.now}
				connected={view.quotaConnected}
				reload={() => {}}
			/>{/if}
	{/snippet}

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
