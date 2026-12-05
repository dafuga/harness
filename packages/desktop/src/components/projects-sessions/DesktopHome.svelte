<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_k36nzpchr3 -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount, setContext, tick, type Snippet } from 'svelte';
	import Modal from '$shared/Modal.svelte';
	import type { HomeSection } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import HubHomeHeader from '$reports/components/projects-sessions/hub-home/HubHomeHeader.svelte';
	import HubHomeCards from '$reports/components/projects-sessions/hub-home/HubHomeCards.svelte';
	import HubHomeDialogs from '$reports/components/projects-sessions/hub-home/HubHomeDialogs.svelte';
	import HubPersonalWorkspace from '$reports/components/projects-sessions/hub-home/HubPersonalWorkspace.svelte';
	import { createNativeListsClient } from '../../utils/projects-sessions/nativeListsClient.svelte';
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
	import type { Workspace } from '../../lib/stores/projects-sessions/workspace.svelte';
	import {
		createNativeHomeStore,
		sharedNativeHome
	} from '../../lib/stores/projects-sessions/nativeHome.svelte';
	import { desktopHomeView } from '../../utils/projects-sessions/desktopHomeView';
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
	}: {
		workspace: Workspace;
		accountName?: string;
		signOut: () => void;
		/** Linked devices on the Mac; the connection to the computer on the iPhone. */
		phone?: Snippet;
		needsOnly?: boolean;
		surface?: 'mac' | 'phone';
		/** A paired phone offers the Project Overview only once its account may read it. */
		overview?: boolean;
		/** The iPhone's saved inbox, shown while its computer does not answer. */
		unread?: Snippet;
	} = $props();
	const shared = sharedNativeHome();
	const source =
		shared ??
		createNativeHomeStore(() => ({
			read: async () => workspace.bridge?.homeSnapshot?.(),
			send: workspace.bridge?.homeChat,
			inbox: workspace.bridge?.trackerInbox
		}));
	if (!homeCosChat())
		provideHomeCosChat(
			() => void source.sync(),
			() => workspace.bridge?.homeOutgoing
		);
	if (!shared) setContext(hubSpecDocumentKey, source.loadDocument);
	const personalActions = nativePersonalActions(
		() => workspace.bridge?.homeOutgoing,
		() => void source.sync()
	);
	// Svelte state proxies cannot cross the Mac's context bridge, so a write sends a plain copy.
	const lists = createNativeListsClient(() => {
		const bridge = workspace.bridge?.homeLists;
		return (
			bridge && {
				read: () => bridge.read(),
				write: (payload) => bridge.write($state.snapshot(payload))
			}
		);
	});
	let selected = $state<HomeSection | null>(null);
	let agentId = $state<string>();
	let dialog = $state<'create' | 'devices' | null>(null);
	let vaultIssue = $state('');
	let vaultPending = $state(0);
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
		void lists.load();
		const leave = source.showSchemePage();
		const stop = shared ? (void source.sync(), undefined) : source.start();
		refreshVault();
		window.addEventListener('focus', refreshVault);
		return () => (window.removeEventListener('focus', refreshVault), leave(), stop?.());
	});
</script>

<hx-div class="home-scheme">
	<hx-div class="home-page hh-home native-home" data-surface={surface}>
		<!-- prettier-ignore -->
		<HubHomeHeader {view} link={source.link} freshness={source.freshness} {accountName} {accountMenu} {needsOnly} {open} board={!needsOnly} needsHref={resolve('/') + '?view=needs-you'} />
		{#if source.link === 'live'}
			<hx-p class="po-page hh-page hh-live" role="status" aria-label="Updates" data-state="live">
				Live
			</hx-p>
		{/if}
		<hx-main
			class="po-page hh-page"
			data-harness-component="desktop-home"
			aria-labelledby="hh-title"
		>
			{#if needsOnly}
				<HubHomeCards {view} {open} send={source.send} receipt={source.receipt} {needsOnly} />
				<hx-div class="native-home-actions">
					<hx-a class="po-action" href={resolve('/tracker')}>All Tracker items</hx-a>
				</hx-div>
			{:else}
				<HubPersonalWorkspace
					{view}
					actions={personalActions}
					{lists}
					{open}
					send={source.send}
					receipt={source.receipt}
					onOpenVault={canOpenVault ? () => void openVault() : undefined}
					{vaultPending}
					vaultError={vaultIssue}
				>
					{#snippet accountPanel()}{@render accountMenu()}{/snippet}
				</HubPersonalWorkspace>
				{#if source.settled && !source.home}{@render unread?.()}{/if}
			{/if}
		</hx-main>
		{#if selected}
			<HubHomeDialogs
				{selected}
				{view}
				{agentId}
				{open}
				{projectActions}
				send={source.send}
				receipt={source.receipt}
				reload={() => {
					void source.sync();
					void workspace.loadProjects();
				}}
				{close}
			/>
		{/if}
		<Modal
			open={dialog === 'create'}
			title="New project"
			variant="text"
			onClose={() => (dialog = null)}
		>
			<GameCreate />
		</Modal>
		<Modal
			open={dialog === 'devices'}
			title={surface === 'mac' ? 'Linked devices' : 'Connection'}
			variant="text"
			onClose={() => (dialog = null)}
		>
			{@render phone?.()}
		</Modal>
	</hx-div>
</hx-div>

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
