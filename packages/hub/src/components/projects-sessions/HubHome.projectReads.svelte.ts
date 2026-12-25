// @harness-uid u_c5tekwialp
import { SvelteMap } from 'svelte/reactivity';
import type { ProjectSummary } from 'collaboration';
import type { ProjectSnapshot } from '../../../../desktop/src/models/development-tooling/Desktop.types';
import { browserContext } from '../../utils/development-tooling/browserContext';
import type { HubPageId } from '$reports/components/projects-sessions/hub-home/hubPagesShell.types';
import { untrack } from 'svelte';
export function hubProjectReads(activePage: () => HubPageId, dataPage: () => HubPageId) {
	const { api, session } = browserContext();
	let flight = 0;
	let list = $state<ProjectSummary[] | null>(null);
	let projectSnapshots = $state<Record<string, ProjectSnapshot>>({});
	const { readProject, clear } = snapshotReader(activePage, (id, snapshot) => {
		projectSnapshots = { ...projectSnapshots, [id]: snapshot };
	});
	let projectError = $state(false);
	resetOnScopeChange(
		() => [session.actor?.id, activePage(), dataPage()],
		() => {
			flight++;
			list = null;
			projectError = false;
			projectSnapshots = {};
			clear();
		}
	);
	return {
		listProjects,
		readProject,
		close() {
			flight++;
			clear();
		},
		get list() {
			return list;
		},
		get failed() {
			return projectError && !list?.length;
		},
		get snapshots() {
			return projectSnapshots;
		}
	};
	function listProjects() {
		if (dataPage() !== activePage()) return;
		const actor = session.actor?.id;
		const request = ++flight;
		const page = activePage();
		if (!actor || (page !== 'home' && page !== 'projects')) return;
		const current = () =>
			request === flight && actor === session.actor?.id && page === activePage();
		loadList(api, page, current, (value) => {
			list = value;
			projectError = !value;
			if (value) prefetchProjects(value, readProject);
			else {
				clear();
				projectSnapshots = {};
			}
		});
	}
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
		const request: Promise<ProjectSnapshot> = api
			.get<ProjectSnapshot>('/api/hub-home', { page, resource: 'projectSnapshot', projectId: id })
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
