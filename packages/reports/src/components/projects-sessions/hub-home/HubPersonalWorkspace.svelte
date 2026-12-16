<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_p9wsmain01 -->
<!-- @harness-uid u_mlqcgyt3o4 -->
<script lang="ts">
	import { filterByScope } from '$reports/lib/projects-sessions/hub-home/hubScope';
	import { waitAge } from '$reports/lib/projects-sessions/hub-home/waitAge';
	import { tidyTitle } from './hubHomeBoardText';
	import AppearanceSettings from '$reports/components/shared-primitives/AppearanceSettings.svelte';
	import Modal from '$reports/components/Modal.svelte';
	import EmptyState from '$reports/components/explorer-ui/explorer-kit/EmptyState.svelte';
	import HubCalendarPage from './HubCalendarPage.svelte';
	import HubHomeAgentsSection from './HubHomeAgentsSection.svelte';
	import HubHomeQuota from './HubHomeQuota.svelte';
	import HubHomeUsage from './HubHomeUsage.svelte';
	import HubPagesShell from './HubPagesShell.svelte';
	import HubPersonalAgentsView from './HubPersonalAgentsView.svelte';
	import HubPersonalBoardView from './HubPersonalBoardView.svelte';
	import HubPersonalChatOverlay from './HubPersonalChatOverlay.svelte';
	import HubReplyDetail from './HubReplyDetail.svelte';
	import HubReplyListCard from './HubReplyListCard.svelte';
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
		personal = null,
		actions,
		open,
		send,
		receipt,
		initialPage = 'home',
		accountPanel,
		settingsPanel,
		onOpenVault,
		vaultPending = 0,
		vaultError = '',
		pageOverrides
	}: PersonalWorkspaceProps = $props();

	const { state, changeScope, navigate, openAgentDetail } = hubPersonalWorkspaceNavigation(
		() => personal?.scope,
		(next) => actions.setScope(next)
	);
	const activePage = $derived(state.chosenPage ?? initialPage);
	const scope = $derived(state.scope);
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
	/** The web Vault is a status page; the Mac app hands off to the paired iPhone instead. */
	const openVault = $derived(onOpenVault ?? (() => (state.vaultOpen = true)));
	const chatAgent = $derived(agents.find((agent) => agent.id === state.chatAgentId) ?? null);
	const chatDrafts = $derived(
		(personal?.drafts ?? [])
			.filter((draft) => draft.agentId === state.chatAgentId)
			.map(toOutgoingDraft)
	);
	const chatMessages = $derived(
		(personal?.messages ?? []).filter((msg) => msg.agentId === state.chatAgentId)
	);
	const selectedDetail = $derived(
		state.detailAgentId ? buildAgentDetail(state.detailAgentId, view, personal) : null
	);
	const homeReplyPair = $derived(
		replyPairs.find((pair) => pair.task.id === state.homeReplyId) ?? null
	);

	export function showWorkTasks(): void {
		if (scope === 'personal') state.scope = 'both';
		navigate('tasks');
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
	onOpenVault={openVault}
	{vaultError}
>
	{#snippet computers()}
		{#if view.openAsks.length}
			<hx-section class="hp-section" aria-label="Needs you">
				<hx-div class="hp-section-head">
					<hx-h2 class="hp-section-title">Needs you</hx-h2>
					<hx-button type="button" class="hp-secondary-btn" onclick={() => navigate('tasks')}
						>Open Tasks</hx-button
					>
				</hx-div>
				<hx-ul class="hp-reply-list" aria-label="Work questions waiting">
					{#each view.openAsks as ask (ask.itemId)}
						<hx-li class="hp-home-ask">
							<hx-span class="hp-home-ask-title">{tidyTitle(ask.title)}</hx-span>
							<hx-span class="hp-home-ask-meta"
								>{ask.agentName} · waiting {waitAge(ask.since, view.now)}</hx-span
							>
						</hx-li>
					{/each}
				</hx-ul>
			</hx-section>
		{/if}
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
							open={(task) => (state.homeReplyId = task.id)}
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
		{#if view.quota?.length}<HubHomeQuota
				quota={view.quota}
				now={view.now}
				connected={view.quotaConnected}
				reload={() => {}}
			/>{/if}
	{/snippet}

	{#if pageOverrides?.[activePage]}
		{@render pageOverrides[activePage]?.({ scope })}
	{:else if activePage === 'tasks'}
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
			onOpenChat={(id) => (state.chatAgentId = id)}
			onSelectDetail={(id) => (state.detailAgentId = id)}
			onClearDetail={() => (state.detailAgentId = null)}
			{actions}
		/>
	{:else if activePage === 'settings'}
		<hx-div class="hp-settings">
			{#if accountPanel}
				<hx-section class="hp-settings-group" aria-label="Account">
					<hx-h2 class="hp-settings-title">Account</hx-h2>
					{@render accountPanel()}
				</hx-section>
			{/if}
			<hx-section class="hp-settings-group" aria-label="Appearance">
				<AppearanceSettings />
			</hx-section>
			{#if settingsPanel}
				<hx-section class="hp-settings-group" aria-label="Notifications and linked computers">
					{@render settingsPanel()}
				</hx-section>
			{/if}
		</hx-div>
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
					state.homeReplyId = null;
					state.chatAgentId = agentId;
				}}
				onClose={() => (state.homeReplyId = null)}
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
		onClose={() => (state.chatAgentId = null)}
		draftActions={{
			send: (version) => actions.sendDraft(version.id, version.revision),
			discard: (version) => actions.discardDraft(version.id, version.revision),
			edit: (version, fields) => actions.editDraft(version.id, version.revision, fields.body)
		}}
	/>
{/if}

<Modal
	isOpen={state.vaultOpen}
	title="Vault"
	variant="section"
	onClose={() => (state.vaultOpen = false)}
>
	<hx-div class="hp-vault">
		<hx-div class="hp-vault-tiles">
			<hx-div class="hp-vault-tile">
				<hx-span class="hp-vault-tile-label">Waiting requests</hx-span>
				<hx-span class="hp-vault-tile-count">{vaultPending}</hx-span>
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
