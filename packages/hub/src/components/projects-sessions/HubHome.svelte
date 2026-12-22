<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_mqkhzvyhou -->
<!-- @harness-view overview -->
<script lang="ts">
	import { page } from '$app/state';
	import { workOverview } from '$reports/components/projects-sessions/hub-home/hubHomeStatusText';
	import { homeBoard } from '$reports/components/projects-sessions/hub-home/hubHomeMerge';
	import { SvelteMap } from 'svelte/reactivity';
	import type { ProjectSummary } from 'collaboration';
	import type { ProjectSnapshot } from '../../../../desktop/src/models/development-tooling/Desktop.types';
	import type { HomeSection } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import { onMount, tick, untrack, setContext } from 'svelte';
	import { browserContext } from '../../utils/development-tooling/browserContext';
	import { quotaForHome } from '$reports/lib/projects-sessions/hub-home/quotaView';
	import {readProjectParts} from '$reports/lib/projects-sessions/hub-home/ProjectsFactory.read';
 import {homeSnapshot,pageApi,pageTransport} from './hubHomeClient';
	import { hubHomeSource } from './hubHomeSource.svelte';
	import { provideHubSpecDocuments } from '$reports/components/projects-sessions/hub-home/hubSpecDocument';
	import { homeCosChat } from '$reports/components/projects-sessions/hub-home/hubHomeChatContext.svelte';
	import * as presentation from '$reports/components/projects-sessions/hub-home/hubHomePresentation';
	import type * as Home from '$reports/components/projects-sessions/hub-home/hubHomeView.types';
	import AccountMenu from '../accounts-access/AccountMenu.svelte';
	import HubHomeNotifications from './HubHomeNotifications.svelte';
	import LinkedComputers from '../accounts-access/LinkedComputers.svelte';
	import HubHomeDialogs from '$reports/components/projects-sessions/hub-home/HubHomeDialogs.svelte';
	import HubPersonalWorkspace from '$reports/components/projects-sessions/hub-home/HubPersonalWorkspace.svelte';
	import { buildReplyPairs } from '$reports/components/projects-sessions/hub-home/hubPersonalWorkspace';
	import type { HubPageId } from '$reports/components/projects-sessions/hub-home/hubPagesShell.types';
	import type { TaskPreferences } from '$reports/lib/projects-sessions/hub-home/SettingsFactory.types';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
	import { createHubPersonalClient } from './hubPersonalClient.svelte';
	import { followNeedsLink } from './followNeedsLink.svelte';
	import HubBuiltReminders from './HubBuiltReminders.svelte';
	import { workspaceReader } from '../../lib/projects-sessions/hubPlansCollection';
	import HubPlansCollection from './HubPlansCollection.svelte';
	import HubBuiltSettings from './HubBuiltSettings.svelte';
	import HubBuiltTasksDuet from './HubBuiltTasksDuet.svelte';
	import HubComputersPage from '../../built/pages/HubComputersPage.svelte';
	import type { HubHomeServices } from './hubHomeSource.types';
	import type {
		ComputerCard,
		ComputerModeAction,
		ComputersListError
	} from '../../lib/factories/ComputersFactory.types';
	import { homeDownloadConfig } from '../../configs/public-site/homeDownloadConfig';
	import '$reports/lib/styles/home-scheme.css';
	import '$reports/lib/styles/hub-home/index.css';
	let {
		defaultPage = 'home',
		computers,
		readExplorer,
		settingsStorage,
		taskPreferences,
		openPersonalTasks
	}: HubHomeServices & { defaultPage?: HubPageId } = $props();
	const { api, session } = browserContext();
	const initialPage = $derived(
		(page.url.searchParams.get('page') as HubPageId | null) ?? defaultPage
	);

	const source = hubHomeSource();
	let selectedPage = $state<HubPageId | null>(null);
	const activePage = $derived(selectedPage ?? initialPage);
	let previewPage = $state<HubPageId | null>(null);
	const dataPage = $derived(activePage === 'projects' && previewPage ? previewPage : activePage);
	setContext('harness:preview-page', (page: HubPageId | null) => { previewPage = page; });
	const personal = createHubPersonalClient(
		untrack(() => session.actor?.id),
		() => ['home', 'tasks', 'agents', 'reminders', 'scheduled'].includes(dataPage)
			? pageTransport(dataPage) : null
	);
	const projectFetch = pageTransport('projects');
	setContext('harness:page-fetch', pageTransport);
	$effect.pre(() => { void personal.load(); });
	setContext('harness:page-data', (name: HubPageId | null) => {
		selectedPage = name;
	});
	$effect.pre(() => {
		source.selectPage?.(dataPage);
	});
	onMount(() => () => source.selectPage?.('home'));
	const cosChat = homeCosChat()!;
	let workspace: ReturnType<typeof HubPersonalWorkspace> | undefined = $state();
	let selected = $state<HomeSection | null>(null);
	let agentId = $state<string | undefined>();
	let list = $state<ProjectSummary[] | null>(null);
	let projectSnapshots = $state<Record<string, ProjectSnapshot>>({});
	const projectFlights = new SvelteMap<string, Promise<ProjectSnapshot>>();
	let projectError = $state(false);
	let computersState = $state<{
		actor?: string;
		rows: ComputerCard[];
		loading: boolean;
		error: ComputersListError | null;
		fallback: boolean;
	}>({ rows: [], loading: false, error: null, fallback: false });
	let computerPending = $state<{ id: string; action: ComputerModeAction } | null>(null);
	let computersFlight = 0;
	let flight = 0;
	let opener: HTMLElement | null = null;
	const home = $derived(source.home);
	const live = $derived(source.live);
	const now = $derived(source.now);
	const snapshot = $derived(source.snapshot);
	const quota = $derived(
		quotaForHome(snapshot?.providers.quota, homeSnapshot(home)?.providers.quota, now)
	);
	const settled = $derived(Boolean(snapshot) || (home !== null && live !== null));
	const routinesConnected = $derived(
		Array.isArray(snapshot?.providers.routines) &&
			!presentation.staleReading(snapshot.providers.routinesReadAt, now)
	);
	const board = $derived(snapshot ? homeBoard(snapshot, routinesConnected, now) : null);
	const pastDue = $derived(board?.pastDue ?? []);
	const unavailable = { status: 'unavailable' } as const;
	const overview = $derived(
		workOverview(snapshot?.overview ?? (settled ? unavailable : null), pastDue)
	);
	const linkedComputers = $derived(live?.linked ?? 0);
	const projectsFailed = $derived(projectError && !list?.length);
	const view: Home.HomeView = $derived({
		overview,
		agents: snapshot?.agents ?? (settled ? [] : null),
		openAsks: snapshot?.openAsks ?? [],
		reminders: snapshot?.reminders ?? null,
		controlled: source.controlled,
		plans: snapshot?.plans ?? null,
		schedule: board?.upcoming ?? (settled ? [] : null),
		pastDue,
		quota: quota ?? (settled ? [] : null),
		projects: list,
		projectsFailed,
		projectDirectory: snapshot?.projectDirectory ?? homeSnapshot(home)?.projectDirectory,
		trackerProjects: projectsFailed && overview?.status === 'ready' ? overview : null,
		projectSnapshots,
		work: presentation.soonestWork(overview),
		owner: home?.granted ?? false,
		needsMac: settled && !snapshot && !linkedComputers,
		linkedComputers,
		connectMacHref: homeDownloadConfig.mac.path,
		computers: live,
		trackerConnected: overview?.status === 'ready',
		quotaConnected: Array.isArray(quota),
		providerPreference: snapshot?.providerPreference,
		quotaUsage: snapshot?.quotaUsage,
		now
	});
	provideHubSpecDocuments(source.readDocument);
	function listProjects() {
		if (dataPage !== activePage) return;
		const actor = session.actor?.id;
		const request = ++flight;
		const page = activePage;
		if (!actor || (page !== 'home' && page !== 'projects')) return;
		void api.get<ProjectSummary[]>('/api/hub-home', { page, resource: 'projectList' }).then(
			(value) => {
				if (request === flight && actor === session.actor?.id && page === activePage) {
					list = value;
					projectError = false;
					for (const project of value.slice(0, 4)) void readProject(project.id).catch(() => {});
				}
			},
			() => {
				if (request !== flight || actor !== session.actor?.id || page !== activePage) return;
				list = null;
				projectFlights.clear();
				projectSnapshots = {};
				projectError = true;
			}
		);
	}
	$effect.pre(() => {
		// Discard pending and cached project data when either part of the scope changes.
		void session.actor?.id;
		void activePage;
		untrack(() => {
			flight++;
			list = null;
			projectError = false;
			projectSnapshots = {};
			projectFlights.clear();
		});
	});
	onMount(() => {
		const stop = source.onRefresh(listProjects);
		// A return to Home reads again; on first load that read is already under way.
		if (home) source.reread();
		return () => {
			flight++;
			stop();
		};
	});
	followNeedsLink(() => {
		const dialog = selected !== null;
		return {
			asks: view.openAsks,
			openAsk: cosChat.openAsk,
			close,
			dialog,
			showTasks: () => workspace?.showWorkTasks(),
			reload: source.refresh
		};
	});
	function open(section: HomeSection, id?: string) {
		if (!selected)
			opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		agentId = id;
		selected = section;
	}
	function close() {
		const target = opener;
		selected = null;
		opener = null;
		void tick().then(() => target?.focus());
	}
	function readProject(id: string) {
		const active = projectFlights.get(id);
		if (active) return active;
		const actor = session.actor?.id;
		const page = activePage;
		const request: Promise<ProjectSnapshot> = api
			.get<ProjectSnapshot>('/api/hub-home', { page, resource: 'projectSnapshot', projectId: id })
			.then((snapshot) => {
				if (actor !== session.actor?.id || page !== activePage || projectFlights.get(id) !== request)
					throw Error('Project view closed');
				projectSnapshots = { ...projectSnapshots, [id]: snapshot };
				return snapshot;
			})
			.finally(() => {
				if (projectFlights.get(id) === request) projectFlights.delete(id);
			});
		projectFlights.set(id, request);
		return request;
	}
	async function changeSession(id: string, add: boolean) {
		const method = add ? 'POST' : 'DELETE';
		const result = await pageApi(dataPage).send<{ controlled: string[] }>(method, '/api/hub-home/agents', { id });
		source.setControlled(result.controlled);
		source.refresh();
	}
	const resetComputers = () => {
		computersFlight += 1;
		computersState = { rows: [], loading: false, error: null, fallback: false };
		computerPending = null;
	};
	const loadComputers = async () => {
		const actor = session.actor?.id;
		if (!actor || !home?.granted) return resetComputers();
		const turn = ++computersFlight,
			keep = computersState.actor === actor && !computersState.fallback ? computersState.rows : [];
		computersState = { actor, rows: keep, loading: true, error: null, fallback: false };
		const res = await computers.fetchComputers({fetcher:pageTransport('computers')});
		if (turn !== computersFlight || actor !== session.actor?.id || !home?.granted) return;
		if (res.ok)
			return void (computersState = {
				actor,
				rows: res.computers,
				loading: false,
				error: null,
				fallback: false
			});
		const err = res.error ?? { code: 'COMPUTER_OFFLINE', message: '' },
			fallback = computers.isGatewayUnavailable(err);
		computersState = {
			actor,
			rows: fallback || computers.isAuthDenied(err) ? [] : keep,
			loading: false,
			error: fallback ? null : err,
			fallback
		};
	};
	const changeComputerMode = async (card: ComputerCard, action: ComputerModeAction) => {
		const actor = session.actor?.id;
		if (!actor || !home?.granted || computersState.fallback || !card.canControl) return;
		const prep = computers.prepareControlIntent(card, action);
		if (!prep.ok)
			return void (computersState = {
				...computersState,
				error: { code: prep.code, message: prep.error }
			});
		const turn = ++computersFlight;
		computerPending = { id: card.id, action };
		const res = await computers.sendComputerModeIntent(prep.intent,{fetcher:pageTransport('computers')});
		if (turn !== computersFlight || actor !== session.actor?.id || !home?.granted) return;
		computerPending = null;
		if (!res.ok)
			computersState = {
				...computersState,
				error: { code: res.code, message: res.error, status: res.status }
			};
		else await loadComputers();
	};
	const computersActor = $derived(dataPage === 'computers' && home?.granted ? (session.actor?.id ?? null) : null);
	const shownComputers = $derived(
		!computersActor
			? []
			: computersState.fallback
				? computers.fromHomeComputers(
						snapshot?.liveOverview?.machines ?? [],
						snapshot?.liveOverview?.readAt
					)
				: computersState.actor === computersActor
					? computersState.rows
					: []
	);
	$effect(() => {
		const actor = computersActor;
		untrack(() => (actor ? void loadComputers() : resetComputers()));
	});
</script>

<!-- prettier-ignore -->
{#snippet builtPlans()}
 <HubPlansCollection reader={workspaceReader(session.actor?.id,home?.granted ? home.actorId : undefined)} plans={view.plans} agents={view.agents} overview={view.computers?.snapshot?.liveOverview} loading={!settled} refresh={source.refresh} openPlan={(id) => open('plans', id)} />
{/snippet}

{#snippet builtComputers()}<HubComputersPage computers={shownComputers} loading={Boolean(computersActor) && computersState.loading} errorMessage={computersActor && computersState.error ? computers.plainComputerError(computersState.error) : null} readOnly={computersState.fallback} pendingComputerId={computerPending?.id ?? null} pendingAction={computerPending?.action ?? null} onRefresh={() => void loadComputers()} onModeIntent={(card, action) => void changeComputerMode(card, action)} />{/snippet}
<!-- prettier-ignore -->
{#snippet builtReminders({ scope }: { scope: HubScope })}<HubBuiltReminders runs={snapshot ? [...snapshot.scheduled, ...(snapshot.overdue ?? []).filter(job=>job.recurring)] : null} loading={!settled} reminders={view.reminders} stored={personal.snapshot?.reminders ?? []} {scope} now={view.now} send={source.send} receipt={source.receipt} createReminder={personal.actions.createReminder} />{/snippet}
<!-- prettier-ignore -->
{#snippet builtTasks({ scope,preferences }: { scope: HubScope;preferences:TaskPreferences })}{#key session.actor?.id}<HubBuiltTasksDuet personalTasks={session.actor?.id && home?.granted ? source.personalTasks : undefined} {openPersonalTasks} openAsks={view.openAsks} pastDue={view.pastDue} schedule={view.schedule} agents={view.agents} plans={view.plans} liveOverview={snapshot?.liveOverview} replyPairs={buildReplyPairs(personal.snapshot)} {scope} splitWorkPersonal={preferences.split} layout={preferences.layout} now={view.now} send={source.send} receipt={source.receipt} />{/key}{/snippet}
<!-- prettier-ignore -->
{#snippet builtSettings({ preferences }: { scope: HubScope; preferences: TaskPreferences })}<HubBuiltSettings agents={view.agents} {preferences} storage={settingsStorage} />{/snippet}
<hx-div class="home-scheme">
	<hx-div data-harness-component="hub-home">
		<!-- prettier-ignore -->
		<hx-div class="hs-freshness" role="status" aria-label="Home data freshness">{source.freshness}</hx-div>
		<HubPersonalWorkspace
			accountId={session.actor?.id}
			accountName={session.actor?.name}
			bind:this={workspace}
			{readProject}
			readExplorer={api.transport ? ()=>readProjectParts(projectFetch) : readExplorer}
			{taskPreferences}
			commitBuildFetch={projectFetch}
			{view}
			personal={personal.snapshot}
			actions={personal.actions}
			{open}
			send={source.send}
			receipt={source.receipt}
			{initialPage}
			plansLoading={!settled}
			onRetryPlans={source.refresh}
			pageHeaders={['tasks', 'reminders']}
			pageOverrides={{
				plans: builtPlans,
				reminders: builtReminders,
				tasks: builtTasks,
				settings: builtSettings,
				computers: builtComputers
			}}
		>
			{#snippet accountPanel()}<AccountMenu />{/snippet}
			{#snippet settingsPanel()}<HubHomeNotifications /><LinkedComputers />{/snippet}
		</HubPersonalWorkspace>
	</hx-div>
	<!-- prettier-ignore -->
	{#if selected}<HubHomeDialogs {selected} {view} {agentId} {open} send={source.send} {changeSession} receipt={source.receipt} {readProject} reload={source.refresh} {close} />{/if}
</hx-div>
