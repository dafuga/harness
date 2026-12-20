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
	import { onMount, tick } from 'svelte';
	import { browserContext } from '../../utils/development-tooling/browserContext';
	import { homeSnapshot } from './hubHomeClient';
	import { hubHomeSource } from './hubHomeSource.svelte';
	import { provideHubSpecDocuments } from '$reports/components/projects-sessions/hub-home/hubSpecDocument';
	import { homeCosChat } from '$reports/components/projects-sessions/hub-home/hubHomeChatContext.svelte';
	import * as presentation from '$reports/components/projects-sessions/hub-home/hubHomePresentation';
	import type * as Home from '$reports/components/projects-sessions/hub-home/hubHomeView.types';
	import HubHomeHeader from '$reports/components/projects-sessions/hub-home/HubHomeHeader.svelte';
	import FeedbackButton from './FeedbackButton.svelte';
	import AccountMenu from '../accounts-access/AccountMenu.svelte';
	import HubHomeNotifications from './HubHomeNotifications.svelte';
	import LinkedComputers from '../accounts-access/LinkedComputers.svelte';
	import HubHomeCards from '$reports/components/projects-sessions/hub-home/HubHomeCards.svelte';
	import HubHomeDialogs from '$reports/components/projects-sessions/hub-home/HubHomeDialogs.svelte';
	import HubPersonalWorkspace from '$reports/components/projects-sessions/hub-home/HubPersonalWorkspace.svelte';
	import { buildReplyPairs } from '$reports/components/projects-sessions/hub-home/hubPersonalWorkspace';
	import type { HubPageId } from '$reports/components/projects-sessions/hub-home/hubPagesShell.types';
	import { explorerParts } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
	import type { TaskPreferences } from '$reports/lib/projects-sessions/hub-home/SettingsFactory';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
	import { createHubPersonalClient } from './hubPersonalClient.svelte';
	import { followNeedsLink } from './followNeedsLink.svelte';
	import HubBuiltReminders from './HubBuiltReminders.svelte';
	import HubBuiltTasksDuet from './HubBuiltTasksDuet.svelte';
	import { homeDownloadConfig } from '../../configs/public-site/homeDownloadConfig';
	import '$reports/lib/styles/home-scheme.css';
	import '$reports/lib/styles/hub-home/index.css';
	let { defaultPage = 'home' }: { defaultPage?: HubPageId } = $props();
	const { api, session, projects } = browserContext();
	const needsOnly = $derived(page.url.searchParams.get('view') === 'needs-you');
	const initialPage = $derived(
		(page.url.searchParams.get('page') as HubPageId | null) ?? defaultPage
	);
	const personal = createHubPersonalClient();
	const source = hubHomeSource();
	const cosChat = homeCosChat()!;
	let workspace: ReturnType<typeof HubPersonalWorkspace> | undefined = $state();
	let selected = $state<HomeSection | null>(null);
	let agentId = $state<string | undefined>();
	let list = $state<ProjectSummary[] | null>(null);
	let projectSnapshots = $state<Record<string, ProjectSnapshot>>({});
	const projectFlights = new SvelteMap<string, Promise<ProjectSnapshot>>();
	let projectError = $state(false);
	let flight = 0;
	let opener: HTMLElement | null = null;
	const home = $derived(source.home);
	const live = $derived(source.live);
	const now = $derived(source.now);
	const snapshot = $derived(source.snapshot);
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
		plans: snapshot?.plans ?? (settled ? [] : null),
		schedule: board?.upcoming ?? (settled ? [] : null),
		pastDue,
		quota: snapshot?.providers.quota ?? (settled ? [] : null),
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
		quotaConnected: Array.isArray(snapshot?.providers.quota),
		providerPreference: snapshot?.providerPreference,
		quotaUsage: snapshot?.quotaUsage,
		now
	});
	provideHubSpecDocuments(source.readDocument);
	function listProjects() {
		const actor = session.actor?.id;
		const request = ++flight;
		void projects.list().then(
			(value) => {
				if (request === flight && actor === session.actor?.id) {
					list = value;
					projectError = false;
					for (const project of value.slice(0, 4)) void readProject(project.id).catch(() => {});
				}
			},
			() => {
				if (request === flight && actor === session.actor?.id) projectError = true;
			}
		);
	}
	onMount(() => {
		void personal.load();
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
		const request = api
			.get<ProjectSnapshot>(`/api/projects/${encodeURIComponent(id)}/snapshot`)
			.then((snapshot) => {
				if (actor === session.actor?.id) projectSnapshots = { ...projectSnapshots, [id]: snapshot };
				return snapshot;
			})
			.finally(() => projectFlights.delete(id));
		projectFlights.set(id, request);
		return request;
	}
	async function changeSession(id: string, add: boolean) {
		const method = add ? 'POST' : 'DELETE';
		const result = await api.send<{ controlled: string[] }>(method, '/api/hub-home/agents', { id });
		source.setControlled(result.controlled);
		source.refresh();
	}
</script>

<!-- prettier-ignore -->
{#snippet builtReminders({ scope }: { scope: HubScope })}<HubBuiltReminders runs={snapshot ? [...snapshot.scheduled, ...(snapshot.overdue ?? []).filter(job=>job.recurring)] : null} reminders={view.reminders} stored={personal.snapshot?.reminders ?? []} {scope} now={view.now} send={source.send} receipt={source.receipt} createReminder={personal.actions.createReminder} />{/snippet}
<!-- prettier-ignore -->
{#snippet builtTasks({ scope,preferences }: { scope: HubScope;preferences:TaskPreferences })}{#key session.actor?.id}<HubBuiltTasksDuet personalTasks={session.actor?.id && home?.granted ? source.personalTasks : undefined} openAsks={view.openAsks} pastDue={view.pastDue} schedule={view.schedule} agents={view.agents} plans={view.plans} liveOverview={snapshot?.liveOverview} replyPairs={buildReplyPairs(personal.snapshot)} {scope} splitWorkPersonal={preferences.split} layout={preferences.layout} now={view.now} send={source.send} receipt={source.receipt} />{/key}{/snippet}
<hx-div class="home-scheme">
	{#if needsOnly}
		<hx-div class="home-page hh-home">
			<!-- prettier-ignore -->
			<HubHomeHeader {view} link={source.link} {needsOnly} {open} board={false} freshness={source.freshness} accountName={session.actor?.name}>
				{#snippet accountMenu()}<AccountMenu />{/snippet}
				{#snippet notifications()}<HubHomeNotifications />{/snippet}
			</HubHomeHeader>
			<hx-main class="po-page hh-page" data-harness-component="hub-home" aria-labelledby="hh-title">
				<HubHomeCards {view} {open} send={source.send} receipt={source.receipt} {needsOnly} />
			</hx-main>
		</hx-div>
	{:else}
		<hx-div data-harness-component="hub-home">
			<!-- prettier-ignore -->
			<hx-div class="hs-alerts" role="status" aria-label="Home data freshness" style="min-block-size: 1lh; justify-content: center">{source.freshness}</hx-div>
			<HubPersonalWorkspace
				accountId={session.actor?.id}
				accountName={session.actor?.name}
				bind:this={workspace}
				{readProject}
				readExplorer={async () => explorerParts(await api.get('/api/explore'))}
				{view}
				personal={personal.snapshot}
				actions={personal.actions}
				{open}
				send={source.send}
				receipt={source.receipt}
				{initialPage}
				pageHeaders={['tasks', 'reminders']}
				pageOverrides={{ reminders: builtReminders, tasks: builtTasks }}
			>
				{#snippet accountPanel()}<AccountMenu />{/snippet}
				{#snippet settingsPanel()}<HubHomeNotifications /><LinkedComputers /><FeedbackButton
					/>{/snippet}
			</HubPersonalWorkspace>
		</hx-div>
	{/if}
	<!-- prettier-ignore -->
	{#if selected}<HubHomeDialogs {selected} {view} {agentId} {open} send={source.send} {changeSession} receipt={source.receipt} {readProject} reload={source.refresh} {close} />{/if}
</hx-div>
