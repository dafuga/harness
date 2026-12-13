import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { hubPageRoutes } from '$reports/built/hubPagesRoutes';
import type { HubAssemblyManifest } from '$reports/built/runtime/hubAssemblyRuntime.types';
import {
	HubAssemblyStrictError,
	resolveHubAssemblyStrict
} from '$reports/built/runtime/hubAssemblyStrict';
import { loadHubStepRegistry } from '$reports/built/runtime/hubStepRegistry';
import { resolveHubPagesActivation } from '../../src/components/projects-sessions/hubPagesActivation';
import { createHubLiveAdapter, HubLiveAdapterError } from '../../src/built/runtime/hubLiveAdapter';
import type { BrowserApi } from '../../src/utils/browserApi';
import type { ReadHomeResult } from '$reports/components/projects-sessions/hub-home/hubHomeView.types';
import type { OwnerHomeSnapshot } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { OverviewSnapshot } from '$reports/lib/projects-sessions/project-overview/projectOverview.types';
import type { PersonalWorkspaceSnapshot } from '$reports/components/projects-sessions/hub-home/hubPersonalWorkspace.types';
import type { HubAssemblyDeps } from '../../src/components/projects-sessions/HubPagesActivation.types';
import type { HubLiveState } from '../../src/built/runtime/hubLiveAdapter.types';

// Signed-in activation integration against the REAL app types and the current
// strict registry: full portable manifest, loadHubStepRegistry over the
// generated steps, createHubLiveAdapter over a BrowserApi transport double
// that answers with real-shaped client responses (ReadHomeResult /
// OverviewSnapshot / PersonalWorkspaceSnapshot). No samples.json wrappers
// ({hubHome}, {macApp}, ...) are invented anywhere. Where a generated step
// contract still expects such a wrapper, strict resolution must reject and
// activation must return null (original children), never partial props.
// Precise per-step mismatches: output/ember/liveprobe.progress milestone 3.
// Update the pinned failures here only when a factory step is regenerated
// against the real shapes (then the route should start activating).
const hubRoot = fileURLToPath(new URL('../../', import.meta.url));

function realManifest(): HubAssemblyManifest {
	return JSON.parse(
		readFileSync(join(hubRoot, '../reports/specification/hub-pages-command-bindings.json'), 'utf8')
	) as HubAssemblyManifest;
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

const overview: OverviewSnapshot = {
	status: 'ready',
	projects: [
		{
			agent: 'alpha',
			state: 'active',
			liveSessions: 1,
			counts: { open: 1, in_progress: 1, blocked: 0, done: 2 },
			items: [
				{
					id: 't-1',
					title: 'Task one',
					status: 'in_progress',
					updatedAt: '2026-12-13T00:00:00.000Z',
					due: null,
					live: true,
					stale: false
				}
			],
			attention: null,
			blocked: null,
			milestone: null,
			updatedAt: '2026-12-13T00:00:00.000Z'
		}
	],
	machines: [{ name: 'mac', status: 'ok', remoteRuns: 1 }],
	liveSessions: 1
};

const snapshot: OwnerHomeSnapshot = {
	overview,
	agents: [
		{
			id: 'alpha',
			name: 'Alpha',
			state: 'working',
			sessions: 1,
			tasks: [{ itemId: 't-1', title: 'Task one', machine: 'mac' }],
			subAgents: { sessions: 0, tasks: [] },
			itemId: 't-1',
			task: 'Task one',
			machine: 'mac',
			model: null,
			since: '2026-12-13T00:00:00.000Z',
			question: null,
			messages: []
		}
	],
	openAsks: [
		{
			itemId: 't-1',
			agentId: 'alpha',
			agentName: 'Alpha',
			title: 'Task one',
			question: 'Proceed?',
			options: [{ label: 'Yes', effect: 'Proceed.' }],
			since: '2026-12-13T00:00:00.000Z'
		}
	],
	reminders: [
		{
			itemId: 'r-1',
			title: 'Reminder one',
			at: '2026-12-14T09:00:00.000Z',
			repeats: null,
			updatedAt: '2026-12-13T00:00:00.000Z'
		}
	],
	plans: [
		{
			id: 'p-1',
			title: 'Plan one',
			project: 'alpha',
			state: 'approved',
			updatedAt: '2026-12-13T00:00:00.000Z',
			total: 2,
			done: 1,
			steps: [{ id: 's-1', title: 'Step one', done: true }]
		}
	],
	scheduled: [
		{
			id: 'run-1',
			title: 'Run one',
			at: '2026-12-14T09:00:00.000Z',
			agent: 'alpha',
			machine: 'mac',
			source: 'tracker' as const,
			recurring: false,
			paused: false
		}
	],
	providers: { routines: [], quota: [] }
};

const homeResult: ReadHomeResult = { granted: true, actorId: 'actor-1', snapshot };

const personal: PersonalWorkspaceSnapshot = {
	mock: false,
	scope: 'work',
	agents: [],
	drafts: [],
	replyTasks: [],
	reminders: [],
	calendarItems: [],
	chess: null
};

interface Call {
	op: 'get' | 'send';
	method?: string;
	path: string;
	query?: unknown;
	body?: unknown;
}

function fakeApi(calls: Call[], home: ReadHomeResult = homeResult): BrowserApi {
	return {
		get: async (path: string, query?: unknown) => {
			calls.push({ op: 'get', path, query });
			if (path === '/api/hub-home') return home;
			if (path === '/api/tracker-overview') return overview;
			if (path === '/api/hub-personal') return personal;
			if (path === '/api/project-overview') return overview;
			throw new Error(`no fixture GET ${path}`);
		},
		send: async (method: string, path: string, body?: unknown) => {
			calls.push({ op: 'send', method, path, body });
			return { ok: true };
		}
	} as unknown as BrowserApi;
}

/** Layout-equivalent live state: +layout passes home/snapshot/live records. */
function layoutState(pathname: string, records: unknown[]): HubLiveState {
	return { records, values: { pathname, now: 1760000000000 } };
}

async function fullDeps(calls: Call[], home?: ReadHomeResult): Promise<HubAssemblyDeps> {
	const manifest = realManifest();
	const { steps, failures } = await loadHubStepRegistry(manifest);
	expect(failures).toEqual([]);
	const adapter = createHubLiveAdapter({
		api: fakeApi(calls, home),
		manifest,
		actorId: 'actor-1',
		liveState: () => layoutState('/plans', [homeResult, snapshot, null])
	});
	return { manifest, steps, adapter };
}

async function strictFailures(
	deps: HubAssemblyDeps,
	route: string
): Promise<{ factory: string; step: string; prop: string; code: string }[]> {
	const error = await resolveHubAssemblyStrict(deps, { route }).then(
		() => null,
		(caught: unknown) => caught
	);
	expect(error).toBeInstanceOf(HubAssemblyStrictError);
	return (error as HubAssemblyStrictError).failures.map(({ factory, step, prop, code }) => ({
		factory,
		step,
		prop,
		code
	}));
}

const shellBlockers = [
	{
		factory: 'HubPagesShellFactory',
		step: 'load-account-identity-name-avatar',
		prop: 'accountIdentityNameAvatar',
		code: 'STEP_ERROR'
	},
	{
		factory: 'HubpersonalFactory',
		step: 'load-hub-personal',
		prop: 'activeScopeWorkPersonal',
		code: 'STEP_ERROR'
	}
];

describe('current strict registry', () => {
	test('full manifest loads every step with no registry failures', async () => {
		const { steps, failures } = await loadHubStepRegistry(realManifest());
		expect(failures).toEqual([]);
		expect(Object.keys(steps).length).toBe(64);
	});
});

describe('full-manifest signed-in activation fails closed per route', () => {
	test('every route is blocked by the two shell factory mismatches', async () => {
		const calls: Call[] = [];
		const deps = await fullDeps(calls);
		for (const { route } of hubPageRoutes) {
			const concrete = route.replace(':id', 't-1');
			const failures = await strictFailures(deps, concrete);
			expect(failures, route).toEqual(expect.arrayContaining(shellBlockers));
			expect(await resolveHubPagesActivation(deps, 'actor-1', concrete), route).toBeNull();
		}
		expect(calls.every((call) => call.op === 'get')).toBe(true);
	});

	test('page mismatches stay pinned until steps regenerate against real shapes', async () => {
		const calls: Call[] = [];
		const deps = await fullDeps(calls);
		const propsOf = (route: string) =>
			strictFailures(deps, route).then((rows) => rows.map((row) => row.prop));
		expect(await propsOf('/home')).toEqual(
			expect.arrayContaining(['needsYou4', 'blocked1', 'inProgress2', 'agents4', 'value'])
		);
		// The layout holds ONE adapter, so its declared-GET cache warms later
		// local bindings: after /home fetched tracker-overview, projects sits
		// at the top level of the merged bag and count4 resolves (cold-cache
		// it failed projects-required — liveprobe milestone 3). Only the two
		// shell blockers remain here too.
		expect((await strictFailures(deps, '/projects')).map((row) => row.prop).sort()).toEqual(
			shellBlockers.map((row) => row.prop).sort()
		);
		const settings = await strictFailures(deps, '/settings');
		expect(settings).toEqual(
			expect.arrayContaining([
				{
					factory: 'HubSettingsPageFactory',
					step: 'load-mac-app',
					prop: 'macApp',
					code: 'STEP_ERROR'
				}
			])
		);
		const vault = await strictFailures(deps, '/vault');
		expect(vault).toEqual(
			expect.arrayContaining([
				{
					factory: 'VaultFactory',
					step: 'load-link-calendar',
					prop: 'linkCalendar',
					code: 'OUTPUT_NOT_SCALAR'
				}
			])
		);
		const detail = await strictFailures(deps, '/tasks/t-1');
		expect(detail).toEqual(
			expect.arrayContaining([
				{
					factory: 'TaskDetailFactory',
					step: 'present-card',
					prop: 'statusRunning',
					code: 'STEP_ERROR'
				},
				{
					factory: 'TaskDetailFactory',
					step: 'read-card',
					prop: 'allNineLabelsAreVisibleNextILlCheckTheSpacingAroundEachOneCurrentWork',
					code: 'STEP_ERROR'
				}
			])
		);
		// Plans and Needs-you page bindings already resolve from real records:
		// only the two shell blockers remain on those routes.
		for (const route of ['/plans', '/needs-you']) {
			const failures = await strictFailures(deps, route);
			expect(failures.map((row) => row.prop).sort(), route).toEqual(
				shellBlockers.map((row) => row.prop).sort()
			);
		}
	});

	test('refused hub-home read fails closed with no props', async () => {
		const calls: Call[] = [];
		const deps = await fullDeps(calls, { granted: false, snapshot: null, transient: true });
		expect(await resolveHubPagesActivation(deps, 'actor-1', '/home')).toBeNull();
	});
});

describe('trimmed real-type bag activates', () => {
	test('plans count resolves from live snapshot plans with zero transport', async () => {
		const calls: Call[] = [];
		const manifest = trimmed(['HubPagesShell', 'morePhone'], ['HubPlansPage', 'count4']);
		const { steps } = await loadHubStepRegistry(realManifest());
		const adapter = createHubLiveAdapter({
			api: fakeApi(calls),
			manifest,
			actorId: 'actor-1',
			liveState: () => layoutState('/plans', [homeResult, snapshot, null])
		});
		const props = await resolveHubPagesActivation(
			{ manifest, steps, adapter },
			'actor-1',
			'/plans'
		);
		expect(props?.views?.plans?.count4).toBe(1);
		expect(typeof props?.shell?.morePhone).toBe('function');
		expect(calls).toEqual([]);
	});

	test('resolution retries after live records land (liveTick contract)', async () => {
		const calls: Call[] = [];
		const manifest = trimmed(['HubPagesShell', 'morePhone'], ['HubPlansPage', 'count4']);
		const { steps } = await loadHubStepRegistry(realManifest());
		const records: unknown[] = [];
		const adapter = createHubLiveAdapter({
			api: fakeApi(calls),
			manifest,
			actorId: 'actor-1',
			liveState: () => layoutState('/plans', records)
		});
		const deps = { manifest, steps, adapter };
		expect(await resolveHubPagesActivation(deps, 'actor-1', '/plans')).toBeNull();
		records.push(homeResult, snapshot, null);
		const props = await resolveHubPagesActivation(deps, 'actor-1', '/plans');
		expect(props?.views?.plans?.count4).toBe(1);
		expect(calls).toEqual([]);
	});

	test('signed-out and unmapped paths never reach the transport', async () => {
		const calls: Call[] = [];
		const manifest = trimmed(['HubPagesShell', 'morePhone'], ['HubPlansPage', 'count4']);
		const { steps } = await loadHubStepRegistry(realManifest());
		const adapter = createHubLiveAdapter({
			api: fakeApi(calls),
			manifest,
			actorId: 'actor-1',
			liveState: () => layoutState('/plans', [homeResult, snapshot, null])
		});
		const deps = { manifest, steps, adapter };
		expect(await resolveHubPagesActivation(deps, null, '/plans')).toBeNull();
		expect(await resolveHubPagesActivation(deps, 'actor-1', '/tracker-overview')).toBeNull();
		expect(calls).toEqual([]);
	});
});

describe('live adapter transport pins (gap G1)', () => {
	test('bodyless POST fails closed; explicit body is sent unchanged once', async () => {
		const calls: Call[] = [];
		const adapter = createHubLiveAdapter({
			api: fakeApi(calls),
			manifest: realManifest(),
			actorId: 'actor-1'
		});
		const refused = await adapter.request({ method: 'POST', path: '/api/hub-home/chat' }).then(
			() => null,
			(caught: unknown) => caught
		);
		expect(refused).toBeInstanceOf(HubLiveAdapterError);
		expect((refused as HubLiveAdapterError).code).toBe('BODY_REQUIRED');
		expect(calls).toEqual([]);
		const body = { id: 'm1', kind: 'note', text: 'hello' };
		await adapter.request({ method: 'POST', path: '/api/hub-home/chat', body });
		expect(calls).toEqual([{ op: 'send', method: 'POST', path: '/api/hub-home/chat', body }]);
	});
});
