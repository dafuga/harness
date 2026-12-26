// @harness-uid u_c5tekwialp
import { SvelteMap } from 'svelte/reactivity';
import type { ProjectSummary } from 'collaboration';
import type { HomeProjectPartsRead } from '$reports/lib/projects-sessions/hub-home/homeReads.types';
import type { ProjectSnapshot } from '../../../../desktop/src/models/development-tooling/Desktop.types';
import { LinkedReadsService } from '../../services/networking-security/LinkedReadsService';
import { browserContext } from '../../utils/development-tooling/browserContext';
import type { HubPageId } from '$reports/components/projects-sessions/hub-home/hubPagesShell.types';
import { untrack } from 'svelte';
import { pageApi } from './hubHomeClient';
import { liveProjectSnapshot, mergeLiveProjectParts } from './HubHome.liveProjectParts';

function linkedHostApi(api: ReturnType<typeof browserContext>['api'], page: HubPageId) {
	const scoped = pageApi(page);
	return {
		...api,
		get: <T>(path: string, query?: Record<string, string>) =>
			path === '/api/remote/hosts' ? scoped.get<T>(path, query) : api.get<T>(path, query)
	};
}

type ReadState = ReturnType<typeof createReadState>;

function createReadState() {
	const ui = $state<{
		list: ProjectSummary[] | null;
		snapshots: Record<string, ProjectSnapshot>;
		failed: boolean;
	}>({ list: null, snapshots: {}, failed: false });
	return {
		ui,
		shared: undefined as ProjectSummary[] | null | undefined,
		live: null as HomeProjectPartsRead | null,
		liveOnly: [] as string[],
		linked: null as LinkedReadsService | null
	};
}

function closeLinked(state: ReadState) {
	state.linked?.close();
	state.linked = null;
}

function resetReadState(state: ReadState) {
	state.ui.list = null;
	state.ui.failed = false;
	state.ui.snapshots = {};
	state.shared = undefined;
	state.live = null;
	state.liveOnly = [];
	closeLinked(state);
}

function applyProjectReads(
	state: ReadState,
	actor: string,
	onPrefetch: (rows: ProjectSummary[]) => void,
	onClear: () => void
) {
	const merged = mergeLiveProjectParts(state.shared ?? null, state.live, actor);
	state.liveOnly = merged.liveOnlyIds;
	state.ui.list = merged.list;
	state.ui.failed = state.shared === null && !merged.list?.length;
	if (Object.keys(merged.snapshots).length)
		state.ui.snapshots = { ...state.ui.snapshots, ...merged.snapshots };
	if (state.shared) onPrefetch(state.shared);
	else if (!merged.list?.length) (onClear(), (state.ui.snapshots = {}));
}

export function hubProjectReads(activePage: () => HubPageId, dataPage: () => HubPageId) {
	const { api, session } = browserContext();
	const state = createReadState();
	let flight = 0;
	const { readProject, clear } = snapshotReader(
		activePage,
		() => state.linked,
		(id) => state.liveOnly.includes(id),
		(id, snapshot) => (state.ui.snapshots = { ...state.ui.snapshots, [id]: snapshot })
	);
	resetOnScopeChange(
		() => [session.actor?.id, activePage(), dataPage()],
		() => (flight++, clear(), resetReadState(state))
	);
	const apply = (actor: string) =>
		applyProjectReads(state, actor, (rows) => prefetchProjects(rows, readProject), clear);
	return {
		listProjects() {
			if (dataPage() !== activePage()) return;
			const actor = session.actor?.id,
				page = activePage(),
				request = ++flight;
			if (!actor || (page !== 'home' && page !== 'projects')) return;
			const current = () =>
				request === flight && actor === session.actor?.id && page === activePage();
			loadList(api, page, current, (shared) => ((state.shared = shared), apply(actor)));
			state.linked ??= new LinkedReadsService(linkedHostApi(api, page), actor);
			loadLiveParts(state.linked, current, (live) => ((state.live = live), apply(actor)));
		},
		readProject,
		close: () => (flight++, clear(), closeLinked(state)),
		get list() {
			return state.ui.list;
		},
		get failed() {
			return state.ui.failed && !state.ui.list?.length;
		},
		get snapshots() {
			return state.ui.snapshots;
		}
	};
}

function loadLiveParts(
	service: LinkedReadsService,
	current: () => boolean,
	accept: (value: HomeProjectPartsRead) => void
) {
	void service.projectParts().then((result) => {
		if (current() && result.state === 'ready') accept(result.value);
	});
}

function loadList(
	api: ReturnType<typeof browserContext>['api'],
	page: HubPageId,
	current: () => boolean,
	accept: (value: ProjectSummary[] | null) => void
) {
	void api.get<ProjectSummary[]>('/api/hub-home', { page, resource: 'projectList' }).then(
		(value) => {
			if (current()) accept(value);
		},
		() => {
			if (current()) accept(null);
		}
	);
}

function snapshotReader(
	activePage: () => HubPageId,
	linked: () => LinkedReadsService | null,
	isLiveOnly: (id: string) => boolean,
	accept: (id: string, snapshot: ProjectSnapshot) => void
) {
	const { api, session } = browserContext();
	const projectFlights = new SvelteMap<string, Promise<ProjectSnapshot>>();
	return { readProject, clear: () => projectFlights.clear() };
	function readProject(id: string) {
		const active = projectFlights.get(id);
		if (active) return active;
		const actor = session.actor?.id;
		const page = activePage();
		const load = isLiveOnly(id)
			? readLiveSnapshot(linked(), id)
			: api.get<ProjectSnapshot>('/api/hub-home', {
					page,
					resource: 'projectSnapshot',
					projectId: id
				});
		const request: Promise<ProjectSnapshot> = load
			.then((snapshot) => {
				if (
					actor !== session.actor?.id ||
					page !== activePage() ||
					projectFlights.get(id) !== request
				)
					throw Error('Project view closed');
				accept(id, snapshot);
				return snapshot;
			})
			.finally(() => {
				if (projectFlights.get(id) === request) projectFlights.delete(id);
			});
		projectFlights.set(id, request);
		return request;
	}
}

async function readLiveSnapshot(
	service: LinkedReadsService | null,
	projectId: string
): Promise<ProjectSnapshot> {
	if (!service) throw Error('Linked computer unavailable');
	const result = await service.projectParts(projectId);
	const entry =
		result.state === 'ready' ? result.value.projects.find((p) => p.id === projectId) : null;
	if (!entry) throw Error('Live project parts unavailable');
	return liveProjectSnapshot(entry);
}

// Discard pending and cached project data when either the account or page changes.
function resetOnScopeChange(read: () => unknown, reset: () => void) {
	$effect.pre(() => {
		read();
		untrack(reset);
	});
}

function prefetchProjects(list: ProjectSummary[], read: (id: string) => Promise<ProjectSnapshot>) {
	for (const { id } of list.slice(0, 4)) void read(id).catch(() => {});
}
