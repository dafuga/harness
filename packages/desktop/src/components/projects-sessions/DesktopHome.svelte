<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_k36nzpchr3 -->
<script lang="ts">
	import {
		nativeAccountContext,
		type NativeAccountContext
	} from '../../models/development-tooling/Environment.types';
	import { getContext, onMount, setContext, tick } from 'svelte';
	import type { HomeSection } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import type { HubPageContext } from '$reports/components/projects-sessions/hub-home/hubPersonalWorkspace.types';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
	import HubBuiltReminders from '$hub/components/projects-sessions/HubBuiltReminders.svelte';
	import HubBuiltTasksDuet from '$hub/components/projects-sessions/HubBuiltTasksDuet.svelte';
	import HubComputersPage from '$hub/built/pages/HubComputersPage.svelte';
	import { fromHomeComputers } from '$hub/lib/factories/ComputersFactory';
	import { personalTaskSession } from '$hub/lib/factories/TasksFactory';
	import {
		readTaskPreferences,
		saveTaskPreferences
	} from '$reports/lib/projects-sessions/hub-home/SettingsFactory';
	import HubHomeDialogs from '$reports/components/projects-sessions/hub-home/HubHomeDialogs.svelte';
	import HubPersonalWorkspace from '$reports/components/projects-sessions/hub-home/HubPersonalWorkspace.svelte';
	import BrowserSessionWindow from '$reports/components/projects-sessions/hub-home/BrowserSessionWindow.svelte';
	import {
		createTakeOverController,
		type ResolvedTakeOver
	} from '$reports/components/projects-sessions/hub-home/vaultTakeOverBridge';
	import type { BrowserFacts } from '../../../../remote/src/models/networking-security/RemoteBrowser.types';
	import type { PrivateBrowserListItem } from '$reports/components/projects-sessions/hub-home/PrivateBrowserViewer.types';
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
	import { privateBrowserConnectKey } from '$reports/components/projects-sessions/hub-home/PrivateBrowserViewer';
	import '$reports/lib/styles/home-scheme.css';
	import '$reports/lib/styles/hub-home/index.css';
	import type { DesktopHomeProps } from '../../utils/projects-sessions/desktopHomeView.types';
	import {
		createNativeHomeStore,
		sharedNativeHome
	} from '../../lib/stores/projects-sessions/nativeHome.svelte';
	import { homeTaskCounter } from '$reports/components/projects-sessions/hub-home/homePageData';
	import { desktopHomeView, nativeTaskCount } from '../../utils/projects-sessions/desktopHomeView';
	let { workspace, accountName, signOut, surface = 'mac', unread }: DesktopHomeProps = $props();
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
	if (account?.environment?.connectPrivateBrowser) {
		setContext(privateBrowserConnectKey, account.environment.connectPrivateBrowser);
	}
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
	let selected = $state<HomeSection | null>(null);
	let agentId = $state<string>();
	let vaultIssue = $state('');
	let vaultPending = $state<number>();
	let resolvedPreviewHost = $state<string>();
	let takeOverSessions = $state<(PrivateBrowserListItem & BrowserFacts)[]>([]);
	let activeTakeOver = $state<ResolvedTakeOver | null>(null);
	let opener: HTMLElement | null = null;
	const takeOver = createTakeOverController({
		isSignedIn: () => account.signedIn,
		getSessions: () => takeOverSessions,
		openViewer: (resolved) => {
			vaultIssue = '';
			activeTakeOver = resolved;
		},
		closeViewer: () => {
			activeTakeOver = null;
		},
		openVaultRequest: (requestId) => {
			void openVault(requestId);
		}
	});
	const canOpenVault = $derived(Boolean(workspace.remote.phone?.openVault));
	$effect(() => {
		if (!account.signedIn) {
			resolvedPreviewHost = undefined;
			return;
		}
		const direct = workspace.bridge?.projectPreviewHost;
		if (direct) {
			resolvedPreviewHost = direct;
			return;
		}
		const read = workspace.bridge?.readProjectPreviewHost;
		if (!read) {
			resolvedPreviewHost = undefined;
			return;
		}
		let active = true;
		void read()
			.then((host) => {
				if (active) resolvedPreviewHost = host;
			})
			.catch(() => {
				if (active) resolvedPreviewHost = undefined;
			});
		return () => {
			active = false;
		};
	});
	const view = $derived(
		desktopHomeView(source.home, workspace, {
			settled: source.settled,
			now: source.now,
			surface,
			projectPreviewHost: account.signedIn
				? (workspace.bridge?.projectPreviewHost ?? resolvedPreviewHost)
				: undefined
		})
	);
	const refreshVault = () =>
		workspace.remote.phone?.openVault &&
		void readVaultPendingCount().then((n) => (vaultPending = n));
	const openVault = async (requestId?: string) => {
		vaultIssue = '';
		vaultIssue = await openNativeVault(
			workspace.remote.phone?.openVault
				? () => workspace.remote.phone!.openVault!(requestId)
				: undefined
		);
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
		const stopTakeOver = workspace.remote.phone?.onVaultTakeOver?.((wish) => {
			const read = workspace.bridge?.browserSessions;
			if (!account.signedIn || !read) {
				activeTakeOver = null;
				vaultIssue = 'That browser session is no longer open.';
				return;
			}
			void read()
				.catch(() => [] as (PrivateBrowserListItem & BrowserFacts)[])
				.then((sessions) => {
					takeOverSessions = sessions;
					if (!takeOver.handleWish(wish)) {
						activeTakeOver = null;
						vaultIssue = 'That browser session is no longer open.';
					}
				});
		});
		refreshVault();
		window.addEventListener('focus', refreshVault);
		return () => (
			window.removeEventListener('focus', refreshVault),
			stopTakeOver?.(),
			leave(),
			stop?.()
		);
	});
</script>

<hx-div class="home-scheme">
	<hx-div class="native-home" data-surface={surface} data-harness-component="desktop-home">
		<HubPersonalWorkspace
			accountId={account?.accountId}
			{accountName}
			{view}
			taskPreferences={{ read: readTaskPreferences, save: saveTaskPreferences }}
			actions={personalActions}
			{open}
			send={source.send}
			receipt={source.receipt}
			onOpenVault={canOpenVault ? () => void openVault() : undefined}
			{vaultPending}
			vaultError={vaultIssue}
			plansLoading={!source.settled}
			onRetryPlans={() => {
				void source.sync();
				void workspace.loadProjects();
			}}
			pageHeaders={['tasks', 'reminders']}
			pageOverrides={{ tasks: builtTasks, reminders: builtReminders, computers: builtComputers }}
		>
			{#snippet accountPanel()}{@render accountMenu()}{/snippet}
		</HubPersonalWorkspace>
		{#if source.settled && !source.home}{@render unread?.()}{/if}
	</hx-div>
	<!-- prettier-ignore -->
	{#if selected}<HubHomeDialogs {selected} {view} {agentId} {open} send={source.send} receipt={source.receipt} reload={() => { void source.sync(); void workspace.loadProjects(); }} {close} />{/if}
	{#if activeTakeOver}
		<BrowserSessionWindow
			sessions={takeOverSessions}
			selected={activeTakeOver.sessionId}
			canUseSavedCard={activeTakeOver.canUseSavedCard}
			onHandBack={() => takeOver.handBack()}
			onUseSavedCard={activeTakeOver.canUseSavedCard ? () => takeOver.useSavedCard() : undefined}
			closed={() => {
				activeTakeOver = null;
			}}
			statechanged={() => {}}
			ended={() => {}}
		/>
	{/if}
</hx-div>
{#snippet builtComputers()}
	<HubComputersPage
		computers={fromHomeComputers(
			source.home?.liveOverview?.machines ?? [],
			source.home?.liveOverview?.readAt
		)}
		loading={!source.settled}
		readOnly
		onRefresh={() => void source.sync()}
	/>
{/snippet}

{#snippet builtReminders({ scope }: { scope: HubScope })}
	<HubBuiltReminders
		runs={source.home
			? [...source.home.scheduled, ...(source.home.overdue ?? []).filter((job) => job.recurring)]
			: null}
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
		openPersonalTasks={personalTaskSession}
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
	<hx-span class="account-name">{accountName}</hx-span>
	<hx-button type="button" class="po-action" onclick={signOut}>Log out</hx-button>
{/snippet}
