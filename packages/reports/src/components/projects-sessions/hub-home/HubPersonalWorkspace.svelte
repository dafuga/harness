<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_p9wsmain01 -->
<!-- @harness-uid u_mlqcgyt3o4 -->
<script lang="ts">
 import {setContext, type Snippet} from 'svelte';
 import {projectComposition} from '$reports/lib/projects-sessions/hub-home/pageContracts';
 import {providePreview} from '$reports/lib/projects-sessions/hub-home/nativeProjectPreview';
	import Modal from '$reports/components/Modal.svelte';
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
	import VaultPage from './VaultPage.svelte';
	import type { VaultRequestView } from './VaultRequest.types';
	import type { SecretKind, SecretRequirement, SecretSavedSummary } from './SecretForm.types';
	import type { SecureBrowserStatus } from './SecureBrowser.types';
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
		commitBuild,
		commitBuildFetch,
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
		plansLoading = false,
		onRetryPlans,
		vault,
		pageHeaders = [],
		pageOverrides
	}: PersonalWorkspaceProps & {
		vault?: {
			paired?: boolean;
			authorized?: boolean;
			requests?: readonly { id?: string; agent?: string; task?: string; status?: string; time?: string; outcome?: string }[];
			pairingRows?: readonly unknown[];
			loading?: boolean;
			verifiedDevice?: boolean;
			activeRequest?: VaultRequestView | null;
			secretRequirement?: SecretRequirement | null;
			secretSaved?: SecretSavedSummary | null;
			secureBrowser?: { site?: string; timeLeft?: number | string; status?: SecureBrowserStatus | string; computerLabel?: string; taskTitle?: string; error?: string; busy?: boolean } | null;
			onRetry?: () => void;
			onApprove?: (id: string) => void;
			onDeny?: (id: string) => void;
			onDecision?: (intent: { action: 'approve' | 'deny'; id: string; code: string; expiresAt: number }) => void;
			onTakeOver?: (id: string) => void;
			onSaveSecret?: (submission: { id?: string; kind: SecretKind; label: string; site?: string; value: string }) => void | Promise<void>;
			onScanCard?: () => void;
			onHandBack?: () => void;
			onStopBrowser?: () => void;
		};
	} = $props();
 const composition=$state({platforms:false});
 setContext(projectComposition,composition);
 providePreview(()=>view.native);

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
	// Only the verified paired Vault provider can confirm an empty queue.
	const vaultOwner = $derived(view.owner === true);
	const vaultAuthorized = $derived(vaultOwner && vault?.authorized !== false);
	const isNativeVaultHost = $derived(Boolean(view.native && onOpenVault && vaultAuthorized));
	const isVerifiedVaultDevice = $derived(isNativeVaultHost && vault?.verifiedDevice === true);
	const vaultPending = $derived(
		vaultAuthorized &&
			vault?.paired !== false &&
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
	const openVault = $derived(onOpenVault ?? (() => navigate('vault')));
	const chatAgent = $derived(agents.find((agent) => agent.id === navigation.chatAgentId) ?? null);
	const selectedDetail = $derived(
		navigation.detailAgentId ? buildAgentDetail(navigation.detailAgentId, view, personal) : null
	);
	const homeReplyPair = $derived(
		replyPairs.find((pair) => pair.task.id === navigation.homeReplyId) ?? null
	);

	const prototypeLivePages = $derived<Partial<Record<string, Snippet>>>({
		home: pageOverrides?.home ? liveHomeOverride : liveHome,
		tasks: liveTasks,
		projects: liveProjects,
		agents: liveAgents,
		...(pageOverrides?.computers ? { computers: liveComputers } : {}),
		reminders: liveReminders,
		plans: livePlans,
		vault: liveVault,
		settings: liveSettings
	});

	export function showWorkTasks(): void {
		if (scope === 'personal') navigation.scope = 'both';
		navigate('tasks');
	}
</script>

{#snippet liveHome()}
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

{#snippet liveHomeOverride()}
	{@render pageOverrides?.home?.({ scope, preferences })}
{/snippet}

{#snippet liveVault()}
	{#if pageOverrides?.vault}
		{@render pageOverrides.vault({ scope, preferences })}
	{:else}
		<VaultPage
			pending={vaultPending}
			open={onOpenVault}
			paired={vault?.paired}
			authorized={vaultAuthorized}
			requests={vaultAuthorized ? vault?.requests : undefined}
			pairingRows={vaultAuthorized ? vault?.pairingRows : undefined}
			loading={vault?.loading}
			error={vaultError}
			now={view.now}
			verifiedDevice={isVerifiedVaultDevice}
			activeRequest={vaultAuthorized ? vault?.activeRequest : vault?.activeRequest !== undefined ? null : undefined}
			secretRequirement={vaultAuthorized ? vault?.secretRequirement : vault?.secretRequirement !== undefined ? null : undefined}
			secretSaved={vaultAuthorized ? vault?.secretSaved : undefined}
			secureBrowser={vaultAuthorized ? vault?.secureBrowser : vault?.secureBrowser !== undefined ? null : undefined}
			onRetry={vault?.onRetry}
			onApprove={isVerifiedVaultDevice ? vault?.onApprove : undefined}
			onDeny={isVerifiedVaultDevice ? vault?.onDeny : undefined}
			onDecision={isVerifiedVaultDevice ? vault?.onDecision : undefined}
			onTakeOver={vaultAuthorized ? vault?.onTakeOver : undefined}
			onSaveSecret={isVerifiedVaultDevice ? vault?.onSaveSecret : undefined}
			onScanCard={isVerifiedVaultDevice ? vault?.onScanCard : undefined}
			onHandBack={vaultAuthorized ? vault?.onHandBack : undefined}
			onStopBrowser={vaultAuthorized ? vault?.onStopBrowser : undefined}
		/>
	{/if}
{/snippet}

{#snippet liveTasks()}
	{#if pageOverrides?.tasks}
		{@render pageOverrides.tasks({ scope, preferences })}
	{:else}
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
	{/if}
{/snippet}

{#snippet liveReminders()}
	{#if pageOverrides?.reminders}
		{@render pageOverrides.reminders({ scope, preferences })}
	{:else}
		<HubCalendarPage
			entries={calendarEntries}
			{scope}
			now={view.now}
			onCreateReminder={actions.createReminder}
		/>
	{/if}
{/snippet}

{#snippet liveAgents()}
	{#if pageOverrides?.agents}
		{@render pageOverrides.agents({ scope, preferences })}
	{:else}
		<HubPersonalAgentsView
			{maps}
			live={view.agents}
			openWork={(id) => open('agents', id)}
			{agents}
			{scope}
			{selectedDetail}
			onOpenChat={(id) => (navigation.chatAgentId = id)}
			onSelectDetail={(id) => (navigation.detailAgentId = id)}
			onClearDetail={() => (navigation.detailAgentId = null)}
			{actions}
		/>
	{/if}
{/snippet}

{#snippet liveProjects()}
	{#if pageOverrides?.projects}
		{@render pageOverrides.projects({ scope, preferences })}
	{:else}
		{#key accountId}<ProjectsPage
				{view}
				{commitBuild}
				{commitBuildFetch}
				{readProject}
				{readExplorer}
			/>{/key}
	{/if}
{/snippet}

{#snippet livePlans()}
	{#if pageOverrides?.plans}
		{@render pageOverrides.plans({ scope, preferences })}
	{:else}
		<PlansPage
			{maps}
			plans={view.plans}
			agents={view.agents}
			loading={plansLoading}
			retry={onRetryPlans}
			open={(id) => open('plans', id)}
		/>
	{/if}
{/snippet}

{#snippet liveSettings()}
	{#if pageOverrides?.settings}
		{@render pageOverrides.settings({ scope, preferences })}
	{:else}
		<SettingsPage {preferences} {saved} {change} {settingsPanel} {accountPanel} />
	{/if}
{/snippet}

{#snippet liveComputers()}
	{@render pageOverrides?.computers?.({ scope, preferences })}
{/snippet}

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
	vaultError={activePage === 'vault' ? '' : vaultError}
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
		{@render liveHome()}
	{/snippet}
	{#if activePage === 'home' && pageOverrides?.home}
		{@render pageOverrides.home({ scope, preferences })}
	{:else if activePage === 'vault'}
		{@render liveVault()}
	{:else if activePage === 'tasks'}
		{@render liveTasks()}
	{:else if activePage === 'reminders'}
		{@render liveReminders()}
	{:else if activePage === 'agents'}
		{@render liveAgents()}
	{:else if activePage === 'projects'}
		{#if pageOverrides?.projects}
			{@render pageOverrides.projects({ scope, preferences })}
		{:else}
			{#key accountId}<ProjectsPage
					{view}
					{commitBuild}
					{commitBuildFetch}
					{readProject}
					{readExplorer}
					{prototypeLivePages}
				/>{/key}
		{/if}
	{:else if activePage === 'plans'}
		{@render livePlans()}
	{:else if activePage === 'settings'}
		{@render liveSettings()}
	{:else if pageOverrides?.[activePage]}
		{@render pageOverrides[activePage]?.({ scope, preferences })}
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
