import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import type { HubAssemblyManifest } from '../../../src/built/runtime/hubAssemblyRuntime.types';
import { HubAssemblyStrictError } from '../../../src/built/runtime/hubAssemblyStrict';
import {
	createHubLiveAdapter,
	createHubLiveStrictRuntime,
	HubLiveAdapterError
} from '../../../src/built/runtime/hubLiveAdapter';
import type { HubLiveState } from '../../../src/built/runtime/hubLiveAdapter.types';
import {
	fetchHubProjectEntities,
	hubLiveEntityOverlay,
	hubRouteEntityIds,
	hubTaskDetailInput,
	HubLiveEntityError
} from '../../../src/built/runtime/hubLiveEntityResolver';
import { loadHubStepRegistry } from '../../../src/built/runtime/hubStepRegistry';
import type { BrowserApi } from '../../../src/utils/browserApi';

// G4/G5 entity-resolver tests: real manifest and real generated steps; the
// BrowserApi double is only the transport boundary recording calls and
// answering with real client shapes (ReadHomeResult board cards,
// OverviewSnapshot, ProjectSummary, project part summaries). No request is
// made to /api/project-overview: Hub owns /api/tracker-overview instead.
const hubRoot = fileURLToPath(new URL('../../../', import.meta.url));

function realManifest(): HubAssemblyManifest {
	const candidates = [
		join(hubRoot, '../reports/specification/hub-pages-command-bindings.json'),
		join(hubRoot, 'specification/hub-pages-command-bindings.json')
	];
	const path = candidates.find((candidate) => existsSync(candidate));
	if (!path) throw new Error('hub-pages command bindings manifest not found');
	return JSON.parse(readFileSync(path, 'utf8')) as HubAssemblyManifest;
}

function trimmed(...wants: [target: string, prop: string][]): HubAssemblyManifest {
	const plans = realManifest().plans.flatMap((plan) => {
		const bindings = plan.bindings.filter((row) =>
			wants.some(([target, prop]) => target === plan.target && prop === row.prop)
		);
		return bindings.length ? [{ ...plan, bindings }] : [];
	});
	return { version: 1, bindingCount: plans.flatMap((p) => p.bindings).length, excluded: [], plans };
}

const card = {
	column: 'progress',
	project: 'harness',
	row: {
		key: 'k1',
		itemId: 'task-891',
		title: 'Review https://github.com/org/harness/pull/128 on TaskDetail',
		state: 'running',
		outcome: null,
		status: 'active',
		stage: null,
		now: 'Wiring TaskDetail step adapters',
		owner: 'Ada',
		computer: null,
		model: null,
		startedAt: '2026-12-12T22:15:00Z',
		updatedAt: '2026-12-12T22:45:00Z'
	},
	notes: [
		{ at: '2026-12-12T22:20:00Z', text: 'Started reading board card' },
		{ at: '2026-12-12T22:45:00Z', text: 'Verified authorized note extraction' }
	]
};
const homeResult = {
	granted: true,
	actorId: 'actor-1',
	snapshot: {
		overview: { status: 'ready', projects: [], machines: [], liveSessions: 0 },
		agents: [],
		plans: [],
		scheduled: [],
		providers: { routines: null, quota: null },
		liveOverview: {
			readAt: '2026-12-12T22:45:00Z',
			projects: [],
			machines: [],
			hiddenRuns: 0,
			omittedRows: 0,
			board: { cards: [card], counts: [] }
		}
	}
};
const overviewReady = {
	status: 'ready',
	projects: [],
	machines: [{ name: 'mac', status: 'ok' }],
	liveSessions: 1
};
const projectSummary = {
	id: 'proj-1',
	name: 'Harness',
	sourceRepository: { id: 1, owner: 'org', name: 'harness', private: false, installationId: 1 },
	createdAt: '2026-01-01T00:00:00Z',
	ownerId: 'actor-1',
	role: 'owner'
};
const commit = '0123456789012345678901234567890123456789';

interface RecordedCall {
	op: 'get' | 'send';
	method?: string;
	path: string;
	query?: unknown;
	body?: unknown;
}

function fakeApi(overrides: { overview?: unknown; project?: unknown } = {}): {
	api: BrowserApi;
	calls: RecordedCall[];
} {
	const calls: RecordedCall[] = [];
	const api = {
		get: async (path: string, query?: unknown) => {
			calls.push({ op: 'get', path, query });
			if (path === '/api/tracker-overview') return overrides.overview ?? overviewReady;
			if (path === '/api/projects/proj-1') return overrides.project ?? projectSummary;
			if (path === '/api/projects/proj-1/parts/pages') return [{ id: 'hub/home-page' }];
			if (path === '/api/projects/proj-1/parts/components') return [{ id: 'hub/header-nav' }];
			throw new Error(`no live fixture for GET ${path}`);
		},
		send: async (method: string, path: string, body?: unknown) => {
			calls.push({ op: 'send', method, path, body });
			return { ok: true };
		},
		media: async () => {
			throw new Error('media unused');
		},
		bytes: async () => {
			throw new Error('bytes unused');
		}
	} as unknown as BrowserApi;
	return { api, calls };
}

const taskLiveState = (): HubLiveState => ({
	records: [homeResult],
	values: { pathname: '/tasks/task-891', now: Date.parse('2026-12-12T23:00:00Z') }
});

function anyBinding(manifest: HubAssemblyManifest) {
	const plan = manifest.plans.find((entry) => entry.target === 'HubPlansPage')!;
	return { ...plan.bindings.find((row) => row.prop === 'count4')!, target: 'HubPlansPage' };
}

describe('hub route entity ids', () => {
	test('task and project params decode; missing or malformed params yield nothing', () => {
		expect(hubRouteEntityIds('/tasks/task-891')).toEqual({ taskId: 'task-891' });
		expect(hubRouteEntityIds('/projects/proj%201')).toEqual({ projectId: 'proj 1' });
		expect(hubRouteEntityIds('/projects')).toEqual({});
		expect(hubRouteEntityIds('/tasks/%E0%A4%A')).toEqual({});
		expect(hubRouteEntityIds(undefined)).toEqual({});
	});
});

describe('G4 project-overview via the existing tracker-overview client', () => {
	test('declared project-overview never calls that path in Hub; ready snapshot only', async () => {
		const { api, calls } = fakeApi();
		const adapter = createHubLiveAdapter({ api, manifest: realManifest(), actorId: 'actor-1' });
		expect(adapter.declaredRequests).toContain('GET /api/project-overview');
		expect(await adapter.request({ method: 'GET', path: '/api/project-overview' })).toEqual(
			overviewReady
		);
		expect(calls).toEqual([{ op: 'get', path: '/api/tracker-overview', query: {} }]);
	});

	test('unavailable overview and unsigned actor fail closed with no partial data', async () => {
		const unavailable = fakeApi({ overview: { status: 'unavailable' } });
		const adapter = createHubLiveAdapter({
			api: unavailable.api,
			manifest: realManifest(),
			actorId: 'actor-1'
		});
		const error = await adapter.request({ method: 'GET', path: '/api/project-overview' }).then(
			() => null,
			(caught: unknown) => caught
		);
		expect(error).toBeInstanceOf(HubLiveAdapterError);
		expect((error as HubLiveAdapterError).code).toBe('UPSTREAM_REFUSED');

		const unsigned = fakeApi();
		const unsignedAdapter = createHubLiveAdapter({
			api: unsigned.api,
			manifest: realManifest(),
			actorId: () => null
		});
		const unsignedError = await unsignedAdapter
			.request({ method: 'GET', path: '/api/project-overview' })
			.then(
				() => null,
				(caught: unknown) => caught
			);
		expect((unsignedError as HubLiveAdapterError).code).toBe('UNSIGNED');
		expect(unsigned.calls).toEqual([]);
	});

	test('settings macApp binding reaches tracker-overview; generated step rejects missing macApp input', async () => {
		const { api, calls } = fakeApi();
		const manifest = trimmed(['HubSettingsPage', 'macApp']);
		const { steps, failures } = await loadHubStepRegistry(realManifest());
		expect(failures).toEqual([]);
		const runtime = createHubLiveStrictRuntime({ api, manifest, steps, actorId: 'actor-1' });
		const error = await runtime.resolve({ route: '/settings' }).then(
			() => null,
			(caught: unknown) => caught
		);
		expect(error).toBeInstanceOf(HubAssemblyStrictError);
		// Residual generated-step shape gap (apilive G3, not G4 transport):
		// load-mac-app requires a synthetic macApp input the ready overview
		// snapshot does not carry, so it rejects before any output exists.
		expect((error as HubAssemblyStrictError).failures).toEqual([
			expect.objectContaining({
				prop: 'macApp',
				code: 'STEP_ERROR',
				message: expect.stringContaining('MALFORMED_REQUEST')
			})
		]);
		expect(calls).toEqual([{ op: 'get', path: '/api/tracker-overview', query: {} }]);
	});
});

describe('G5 task detail inputs from the signed-in home board', () => {
	test('overlay derives card fields from the granted home record and route id', () => {
		expect(hubTaskDetailInput(taskLiveState())).toMatchObject({
			selectedItemId: 'task-891',
			authorized: true,
			project: 'harness',
			state: 'running',
			rowStatus: 'active',
			startedAt: '2026-12-12T22:15:00Z'
		});
		expect(hubTaskDetailInput(taskLiveState())?.cards).toHaveLength(1);
		expect(
			hubTaskDetailInput({
				...taskLiveState(),
				values: { pathname: '/tasks/task-999' }
			})
		).toBeUndefined();
		expect(hubTaskDetailInput({ records: [{ granted: false, snapshot: null }] })).toBeUndefined();
		expect(hubLiveEntityOverlay(taskLiveState()).selectedItemId).toBe('task-891');
	});

	test('adapter localInput overlays entity fields; no live board yields none', () => {
		const { api, calls } = fakeApi();
		const manifest = realManifest();
		const binding = anyBinding(manifest);
		const live = createHubLiveAdapter({
			api,
			manifest,
			actorId: 'actor-1',
			liveState: taskLiveState
		});
		const bag = live.localInput?.(binding);
		expect(bag?.selectedItemId).toBe('task-891');
		expect(bag?.project).toBe('harness');
		expect(bag?.state).toBe('running');
		expect(bag?.rowStatus).toBe('active');
		expect(bag?.cards).toHaveLength(1);
		expect(calls).toEqual([]);
	});

	test('real TaskDetail steps resolve statusRunning, currentWork and latestNote', async () => {
		const { api, calls } = fakeApi();
		const manifest = trimmed(
			['HubPagesShell', 'morePhone'],
			['TaskDetail', 'statusRunning'],
			['TaskDetail', 'allNineLabelsAreVisibleNextILlCheckTheSpacingAroundEachOneCurrentWork'],
			['TaskDetail', 'allNineLabelsAreVisibleNextILlCheckTheSpacingAroundEachOneLatestNote']
		);
		const { steps, failures } = await loadHubStepRegistry(realManifest());
		expect(failures).toEqual([]);
		const runtime = createHubLiveStrictRuntime({
			api,
			manifest,
			steps,
			actorId: 'actor-1',
			liveState: taskLiveState
		});
		const props = await runtime.resolve({ route: '/tasks/task-891' });
		const detail = props.views?.taskDetail as unknown as Record<string, unknown> | undefined;
		expect(detail?.statusRunning).toBe('running');
		expect(detail?.allNineLabelsAreVisibleNextILlCheckTheSpacingAroundEachOneCurrentWork).toBe(
			'Wiring TaskDetail step adapters'
		);
		expect(detail?.allNineLabelsAreVisibleNextILlCheckTheSpacingAroundEachOneLatestNote).toBe(
			'Verified authorized note extraction'
		);
		expect(calls).toEqual([]);
	});

	test('unknown task id rejects through the strict resolver with no API call', async () => {
		const { api, calls } = fakeApi();
		const manifest = trimmed(['HubPagesShell', 'morePhone'], ['TaskDetail', 'statusRunning']);
		const { steps } = await loadHubStepRegistry(realManifest());
		const runtime = createHubLiveStrictRuntime({
			api,
			manifest,
			steps,
			actorId: 'actor-1',
			liveState: () => ({
				records: [homeResult],
				values: { pathname: '/tasks/task-999', now: Date.parse('2026-12-12T23:00:00Z') }
			})
		});
		const error = await runtime.resolve({ route: '/tasks/task-999' }).then(
			() => null,
			(caught: unknown) => caught
		);
		expect(error).toBeInstanceOf(HubAssemblyStrictError);
		expect(calls).toEqual([]);
	});
});

describe('G5 project detail inputs from existing project clients', () => {
	test('fetch uses browserProjects.get then parts lists only with a pinned commit', async () => {
		const { api, calls } = fakeApi();
		const result = await fetchHubProjectEntities({ api, projectId: 'proj-1', commit });
		expect(result).toMatchObject({
			projectId: 'proj-1',
			authorized: true,
			canOpenProject: true,
			entities: [
				{ id: 'hub/home-page', kind: 'page' },
				{ id: 'hub/header-nav', kind: 'component' }
			]
		});
		expect(calls).toEqual([
			{ op: 'get', path: '/api/projects/proj-1', query: undefined },
			{ op: 'get', path: '/api/projects/proj-1/parts/pages', query: { commit } },
			{ op: 'get', path: '/api/projects/proj-1/parts/components', query: { commit } }
		]);
	});

	test('without a pinned commit no parts request is invented', async () => {
		const { api, calls } = fakeApi();
		const result = await fetchHubProjectEntities({ api, projectId: 'proj-1' });
		expect(result.entities).toBeUndefined();
		expect(calls).toEqual([{ op: 'get', path: '/api/projects/proj-1', query: undefined }]);
	});

	test('blank id and mismatched project fail closed', async () => {
		const { api, calls } = fakeApi();
		const blank = await fetchHubProjectEntities({ api, projectId: '  ' }).then(
			() => null,
			(caught: unknown) => caught
		);
		expect(blank).toBeInstanceOf(HubLiveEntityError);
		expect((blank as HubLiveEntityError).code).toBe('PROJECT_ID_REQUIRED');
		expect(calls).toEqual([]);

		const mismatched = fakeApi({ project: { ...projectSummary, id: 'other' } });
		const wrong = await fetchHubProjectEntities({
			api: mismatched.api,
			projectId: 'proj-1',
			commit
		}).then(
			() => null,
			(caught: unknown) => caught
		);
		expect((wrong as HubLiveEntityError).code).toBe('PROJECT_NOT_AUTHORIZED');
		expect(mismatched.calls).toEqual([
			{ op: 'get', path: '/api/projects/proj-1', query: undefined }
		]);
	});

	test('adapter localInput grants project fields only from an actual project record', () => {
		const { api } = fakeApi();
		const manifest = realManifest();
		const binding = anyBinding(manifest);
		const entities = [
			{ id: 'hub/home-page', kind: 'page' },
			{ id: 'bad', kind: 'widget' }
		];
		const authorized = createHubLiveAdapter({
			api,
			manifest,
			actorId: 'actor-1',
			liveState: () => ({
				records: [projectSummary],
				values: { pathname: '/projects/proj-1', entities }
			})
		});
		const bag = authorized.localInput?.(binding);
		expect(bag?.projectId).toBe('proj-1');
		expect(bag?.authorized).toBe(true);
		expect(bag?.canOpenProject).toBe(true);
		expect(bag?.entities).toEqual([{ id: 'hub/home-page', kind: 'page' }]);

		const noRecord = createHubLiveAdapter({
			api,
			manifest,
			actorId: 'actor-1',
			liveState: () => ({ values: { pathname: '/projects/proj-1', entities } })
		});
		const bareBag = noRecord.localInput?.(binding);
		expect(bareBag?.projectId).toBe('proj-1');
		expect(bareBag?.authorized).toBeUndefined();
		expect(bareBag?.canOpenProject).toBeUndefined();
	});

	test('real ProjectDetail select-tab actions run from the route project id', async () => {
		const { api, calls } = fakeApi();
		const manifest = trimmed(
			['HubPagesShell', 'morePhone'],
			['HubProjectDetailPage', 'apps3'],
			['HubProjectDetailPage', 'changeHistory']
		);
		const { steps, failures } = await loadHubStepRegistry(realManifest());
		expect(failures).toEqual([]);
		const runtime = createHubLiveStrictRuntime({
			api,
			manifest,
			steps,
			actorId: 'actor-1',
			liveState: () => ({
				records: [projectSummary],
				values: { pathname: '/projects/proj-1' }
			})
		});
		const props = await runtime.resolve({ route: '/projects/proj-1' });
		const apps3 = props.views?.projectDetail?.apps3;
		const changeHistory = props.views?.projectDetail?.changeHistory;
		expect(typeof apps3).toBe('function');
		expect(typeof changeHistory).toBe('function');
		await (apps3 as () => Promise<void>)();
		expect(calls).toEqual([]);
	});
});
