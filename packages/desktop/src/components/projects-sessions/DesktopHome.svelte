<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_k36nzpchr3 -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import {
		nativeAccountContext,
		type NativeAccountContext
	} from '../../models/development-tooling/Environment.types';
	import { getContext, onMount, setContext, tick } from 'svelte';
	import Modal from '$shared/Modal.svelte';
	import type { HomeSection } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import type { HubPageContext } from '$reports/components/projects-sessions/hub-home/hubPersonalWorkspace.types';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
	import FeedbackButton from '$hub/components/projects-sessions/FeedbackButton.svelte';
	import { nativeFeedbackSender } from '$hub/lib/factories/FeedbackFactory';
	import HubBuiltReminders from '$hub/components/projects-sessions/HubBuiltReminders.svelte';
	import HubBuiltTasksDuet from '$hub/components/projects-sessions/HubBuiltTasksDuet.svelte';
	import HubHomeHeader from '$reports/components/projects-sessions/hub-home/HubHomeHeader.svelte';
	import HubHomeCards from '$reports/components/projects-sessions/hub-home/HubHomeCards.svelte';
	import HubHomeDialogs from '$reports/components/projects-sessions/hub-home/HubHomeDialogs.svelte';
	import HubPersonalWorkspace from '$reports/components/projects-sessions/hub-home/HubPersonalWorkspace.svelte';
	import {
		nativePersonalActions,
		openNativeVault,
		readVaultPendingCount
	} from '../../utils/projects-sessions/nativePersonalActions';
	import {
		homeCosChat,
		provideHomeCosChat
	} from '$reports/components/projects-sessions/hub-home/hubHomeChatContext.svelte';
	import { hubSpecDocumentKey } from '$reports/components/projects-sessions/hub-home/hubSpecDocument';
	import '$reports/lib/styles/home-scheme.css';
	import '$reports/lib/styles/hub-home/index.css';
	import type { DesktopHomeProps } from '../../utils/projects-sessions/desktopHomeView.types';
	import {
		createNativeHomeStore,
		sharedNativeHome
	} from '../../lib/stores/projects-sessions/nativeHome.svelte';
	import { homeTaskCounter } from '$reports/components/projects-sessions/hub-home/homePageData';
	import { desktopHomeView, nativeTaskCount } from '../../utils/projects-sessions/desktopHomeView';
	import GameCreate from '../game-authoring/GameCreate.svelte';
	import NativeAccountMenu from './NativeAccountMenu.svelte';
	let {
		workspace,
		accountName,
		signOut,
		phone,
		needsOnly = false,
		surface = 'mac',
		overview = false,
		unread
	}: DesktopHomeProps = $props();
	setContext(homeTaskCounter, nativeTaskCount);
	const shared = sharedNativeHome();
	const source =
		shared ??
		createNativeHomeStore(() => ({
			read: async () => workspace.bridge?.homeSnapshot?.(),
			send: workspace.bridge?.homeChat,
			inbox: workspace.bridge?.trackerInbox
		}));
	const account = getContext<NativeAccountContext>(nativeAccountContext);
	const submitFeedback = nativeFeedbackSender(source.send, source.receipt);
	if (!homeCosChat()) provideHomeCosChat(
		() => void source.sync(),
		() => workspace.bridge?.homeOutgoing
	);
	if (!shared) setContext(hubSpecDocumentKey, source.loadDocument);
	const personalActions = nativePersonalActions(
		() => workspace.bridge?.homeOutgoing,
		() => void source.sync()
	);
	let selected = $state<HomeSection | null>(null);
	let agentId = $state<string>();
	let dialog = $state<'create' | 'devices' | null>(null);
	let vaultIssue = $state('');
	let vaultPending = $state<number>();
	let opener: HTMLElement | null = null;
	const canOpenVault = $derived(Boolean(workspace.remote.phone?.openVault));
	const view = $derived(
		desktopHomeView(source.home, workspace, {
			settled: source.settled,
			now: source.now,
			surface
		})
	);
	const refreshVault = () =>
		workspace.remote.phone?.openVault &&
		void readVaultPendingCount().then((n) => (vaultPending = n));
	const openVault = async () => {
		vaultIssue = '';
		vaultIssue = await openNativeVault(workspace.remote.phone?.openVault);
		refreshVault();
	};
	const open = (section: HomeSection, id?: string) => {
		if (!selected && document.activeElement instanceof HTMLElement) opener = document.activeElement;
		agentId = id;
		selected = section;
	};
	const close = () => {
		const target = opener;
		selected = null;
		opener = null;
		void tick().then(() => target?.focus());
	};
	onMount(() => {
		const leave = source.showSchemePage();
		const stop = shared ? (void source.sync(), undefined) : source.start();
		refreshVault();
		window.addEventListener('focus', refreshVault);
		return () => (window.removeEventListener('focus', refreshVault), leave(), stop?.());
	});
</script>

<hx-div class="home-scheme">
	{#if needsOnly}
		<hx-div class="home-page hh-home native-home" data-surface={surface}>
			<!-- prettier-ignore -->
			<HubHomeHeader {view} link={source.link} freshness={source.freshness} {accountName} {accountMenu} {needsOnly} {open} board={false} needsHref={resolve('/') + '?view=needs-you'} />
			<hx-main
				class="po-page hh-page"
				data-harness-component="desktop-home"
				aria-labelledby="hh-title"
			>
				<HubHomeCards {view} {open} send={source.send} receipt={source.receipt} {needsOnly} />
				<hx-div class="native-home-actions">
					<hx-a class="po-action" href={resolve('/tracker')}>All Tracker items</hx-a>
				</hx-div>
			</hx-main>
		</hx-div>
	{:else}
		<hx-div class="native-home" data-surface={surface} data-harness-component="desktop-home">
			<HubPersonalWorkspace
				accountId={account?.accountId}
				{accountName}
				{view}
				actions={personalActions}
				{open}
				send={source.send}
				receipt={source.receipt}
				onOpenVault={canOpenVault ? () => void openVault() : undefined}
				{vaultPending}
				vaultError={vaultIssue}
				pageHeaders={['tasks', 'reminders']}
				pageOverrides={{ tasks: builtTasks, reminders: builtReminders }}
			>
				{#snippet settingsPanel()}<FeedbackButton submit={submitFeedback} />{/snippet}
				{#snippet accountPanel()}{@render accountMenu()}{/snippet}
			</HubPersonalWorkspace>
			{#if source.settled && !source.home}{@render unread?.()}{/if}
		</hx-div>
	{/if}
	<!-- prettier-ignore -->
	{#if selected}<HubHomeDialogs {selected} {view} {agentId} {open} {projectActions} send={source.send} receipt={source.receipt} reload={() => { void source.sync(); void workspace.loadProjects(); }} {close} />{/if}
	<!-- prettier-ignore -->
	<Modal open={dialog === 'create'} title="New project" variant="text" onClose={() => (dialog = null)}><GameCreate /></Modal>
	<!-- prettier-ignore -->
	<Modal open={dialog === 'devices'} title={surface === 'mac' ? 'Linked devices' : 'Connection'} variant="text" onClose={() => (dialog = null)}>{@render phone?.()}</Modal>
</hx-div>
{#snippet builtReminders({ scope }: { scope: HubScope })}
	<HubBuiltReminders
		runs={source.home ? [...source.home.scheduled,...(source.home.overdue??[]).filter(job=>job.recurring)] : null}
		reminders={view.reminders}
		stored={[]}
		{scope}
		now={view.now}
		send={source.send}
		receipt={source.receipt}
	/>
{/snippet}

{#snippet builtTasks({ scope, preferences }: HubPageContext)}<HubBuiltTasksDuet
		personalTasks={source.personalTasks}
		openAsks={view.openAsks}
		pastDue={view.pastDue}
		schedule={view.schedule}
		agents={view.agents}
		plans={view.plans}
		liveOverview={source.home?.liveOverview}
		{scope}
		splitWorkPersonal={preferences.split}
		layout={preferences.layout}
		now={view.now}
		send={source.send}
		receipt={source.receipt}
	/>{/snippet}

{#snippet accountMenu()}
	<NativeAccountMenu
		{surface}
		devices={phone ? () => (dialog = 'devices') : undefined}
		openVault={canOpenVault ? () => void openVault() : undefined}
		{vaultPending}
		{signOut}
	/>
{/snippet}

{#snippet projectActions()}
	{#if surface === 'mac'}
		<hx-button
			type="button"
			class="po-action"
			disabled={workspace.busy}
			onclick={() => void workspace.openProject()}>Open project</hx-button
		>
		<hx-button
			type="button"
			class="po-action"
			aria-haspopup="dialog"
			onclick={() => {
				close();
				dialog = 'create';
			}}>New project</hx-button
		>
	{/if}
	{#if surface === 'mac' || overview}
		<hx-a class="po-action" href={resolve('/projects')}>Project Overview</hx-a>
	{/if}
{/snippet}
