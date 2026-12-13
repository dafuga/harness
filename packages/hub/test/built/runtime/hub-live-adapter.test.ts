import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { resolveHubAssembly } from '../../../src/built/runtime/hubAssemblyRuntime';
import type { HubAssemblyManifest } from '../../../src/built/runtime/hubAssemblyRuntime.types';
import { HubAssemblyStrictError } from '../../../src/built/runtime/hubAssemblyStrict';
import {
	createHubLiveAdapter,
	createHubLiveStrictRuntime,
	declaredHubRequests,
	HubLiveAdapterError
} from '../../../src/built/runtime/hubLiveAdapter';
import type { HubLiveState } from '../../../src/built/runtime/hubLiveAdapter.types';
import { loadHubStepRegistry } from '../../../src/built/runtime/hubStepRegistry';
import type { BrowserApi } from '../../../src/utils/browserApi';

// Live-adapter tests: the real portable manifest and real generated steps;
// the BrowserApi double is only the transport boundary, recording calls and
// answering with real-shaped client responses (ReadHomeResult /
// OverviewSnapshot / PersonalWorkspaceSnapshot). No synthetic step wrappers
// such as { hubHome: ... } are invented here: where generated step contracts
// expect those wrappers, the strict resolver must reject (apilive gaps G1-G5
// in output/ember/apilive.progress) instead of switching to sample props.
const hubRoot = fileURLToPath(new URL('../../../', import.meta.url));

function realManifest(): HubAssemblyManifest {
	return JSON.parse(
		readFileSync(join(hubRoot, 'specification/hub-pages-command-bindings.json'), 'utf8')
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

const homeResult = {
	granted: true,
	actorId: 'actor-1',
	snapshot: {
		overview: { status: 'ready', projects: [], machines: [{ name: 'mac' }], liveSessions: 1 },
		agents: [],
		plans: [
			{ id: 'p1', title: 'One', project: null, state: 'approved', total: 2, done: 1, steps: [] },
			{ id: 'p2', title: 'Two', project: null, state: 'draft', total: 1, done: 0, steps: [] },
			{ id: 'p3', title: 'Three', project: null, state: 'done', total: 1, done: 1, steps: [] }
		],
		scheduled: [],
		providers: { routines: null, quota: null }
	}
};
const overview = { status: 'ready', projects: [], machines: [], liveSessions: 0 };
const personal = {
	mock: false,
	scope: 'work',
	agents: [],
	drafts: [],
	replyTasks: [],
	reminders: [],
	calendarItems: [],
	chess: null
};

interface RecordedCall {
	op: 'get' | 'send';
	method?: string;
	path: string;
	query?: unknown;
	body?: unknown;
}

function fakeApi(overrides: { home?: unknown; failHome?: boolean } = {}): {
	api: BrowserApi;
	calls: RecordedCall[];
} {
	const calls: RecordedCall[] = [];
	const api = {
		get: async (path: string, query?: unknown) => {
			calls.push({ op: 'get', path, query });
			if (path === '/api/hub-home') {
				if (overrides.failHome) throw new Error('transport down');
				return overrides.home ?? homeResult;
			}
			if (path === '/api/tracker-overview') return overview;
			if (path === '/api/hub-personal') return personal;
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

const liveFromHome = (): HubLiveState => ({ records: [homeResult] });

async function liveError(promise: Promise<unknown>): Promise<HubLiveAdapterError> {
	const error = await promise.then(
		() => null,
		(caught: unknown) => caught
	);
	expect(error).toBeInstanceOf(HubLiveAdapterError);
	return error as HubLiveAdapterError;
}

describe('hub live adapter declared requests', () => {
	test('allowlist is exactly the manifest-declared http requests', () => {
		expect(declaredHubRequests(realManifest())).toEqual([
			'GET /api/hub-home',
			'GET /api/hub-personal',
			'GET /api/project-overview',
			'GET /api/tracker-overview',
			'POST /api/hub-home/chat',
			'POST /api/hub-personal'
		]);
	});

	test('undeclared and unsigned requests never reach the transport', async () => {
		const { api, calls } = fakeApi();
		const adapter = createHubLiveAdapter({ api, manifest: realManifest(), actorId: 'actor-1' });
		expect((await liveError(adapter.request({ method: 'GET', path: '/api/nope' }))).code).toBe(
			'UNDECLARED_REQUEST'
		);
		expect(
			(await liveError(adapter.request({ method: 'POST', path: '/api/tracker-overview' }))).code
		).toBe('UNDECLARED_REQUEST');
		const unsigned = createHubLiveAdapter({ api, manifest: realManifest(), actorId: () => null });
		expect(
			(await liveError(unsigned.request({ method: 'GET', path: '/api/tracker-overview' }))).code
		).toBe('UNSIGNED');
		expect(calls).toEqual([]);
	});

	test('GETs use the real client calls, hub-home refusal fails closed', async () => {
		const { api, calls } = fakeApi();
		const adapter = createHubLiveAdapter({ api, manifest: realManifest(), actorId: 'actor-1' });
		expect(await adapter.request({ method: 'GET', path: '/api/hub-home' })).toEqual(homeResult);
		expect(await adapter.request({ method: 'GET', path: '/api/tracker-overview?since=1' })).toEqual(
			overview
		);
		expect(calls).toEqual([
			{ op: 'get', path: '/api/hub-home', query: undefined },
			{ op: 'get', path: '/api/tracker-overview', query: { since: '1' } }
		]);

		const refused = fakeApi({ home: { granted: false, snapshot: null, transient: true } });
		const refusedAdapter = createHubLiveAdapter({
			api: refused.api,
			manifest: realManifest(),
			actorId: 'actor-1'
		});
		expect(
			(await liveError(refusedAdapter.request({ method: 'GET', path: '/api/hub-home' }))).code
		).toBe('UPSTREAM_REFUSED');

		const down = fakeApi({ failHome: true });
		const downAdapter = createHubLiveAdapter({
			api: down.api,
			manifest: realManifest(),
			actorId: 'actor-1'
		});
		expect(
			(await liveError(downAdapter.request({ method: 'GET', path: '/api/hub-home' }))).code
		).toBe('UPSTREAM_REFUSED');
	});

	test('bodyless non-GET fails closed; an explicit body is sent unchanged (gap G1)', async () => {
		const { api, calls } = fakeApi();
		const adapter = createHubLiveAdapter({ api, manifest: realManifest(), actorId: 'actor-1' });
		expect(
			(await liveError(adapter.request({ method: 'POST', path: '/api/hub-home/chat' }))).code
		).toBe('BODY_REQUIRED');
		expect(calls).toEqual([]);
		const body = { id: 'm1', kind: 'note', text: 'hello' };
		expect(await adapter.request({ method: 'POST', path: '/api/hub-home/chat', body })).toEqual({
			ok: true
		});
		expect(calls).toEqual([{ op: 'send', method: 'POST', path: '/api/hub-home/chat', body }]);
		expect(
			(await liveError(adapter.request({ method: 'PUT', path: '/api/hub-personal', body }))).code
		).toBe('UNDECLARED_REQUEST');
	});
});

describe('hub live adapter local input from live state', () => {
	test('no live record yields no input; live snapshot fields merge generically', async () => {
		const { api, calls } = fakeApi();
		const manifest = realManifest();
		const binding = manifest.plans
			.find((plan) => plan.target === 'HubPlansPage')!
			.bindings.find((row) => row.prop === 'count4')!;
		const asBinding = { ...binding, target: 'HubPlansPage' };

		const bare = createHubLiveAdapter({ api, manifest, actorId: 'actor-1' });
		expect(bare.localInput?.(asBinding)).toBeUndefined();

		const live = createHubLiveAdapter({
			api,
			manifest,
			actorId: 'actor-1',
			liveState: liveFromHome
		});
		const bag = live.localInput?.(asBinding);
		expect(bag?.plans).toHaveLength(3);
		expect(bag?.agents).toEqual([]);
		expect(bag?.[binding.port]).toBeDefined();
		expect(calls).toEqual([]);

		// A declared GET fetched earlier becomes live state for local steps.
		await live.request({ method: 'GET', path: '/api/tracker-overview' });
		const cached = createHubLiveAdapter({ api, manifest, actorId: 'actor-1' });
		expect(cached.localInput?.(asBinding)).toBeUndefined();
		const streamedBag = live.localInput?.(asBinding);
		expect(streamedBag?.liveSessions).toBe(0);
	});

	test('plans count4 resolves through the real step from live snapshot plans, with no API call', async () => {
		const { api, calls } = fakeApi();
		const { steps, failures } = await loadHubStepRegistry(realManifest());
		expect(failures).toEqual([]);
		const adapter = createHubLiveAdapter({
			api,
			manifest: realManifest(),
			actorId: 'actor-1',
			liveState: liveFromHome
		});
		const result = await resolveHubAssembly(
			{ manifest: trimmed(['HubPlansPage', 'count4']), steps, adapter },
			{ page: 'plans' }
		);
		expect(result.failures).toEqual([]);
		expect(result.props.views?.plans?.count4).toBe(3);
		expect(calls).toEqual([]);
	});
});

describe('hub live strict runtime', () => {
	test('complete local bag resolves through the strict resolver', async () => {
		const { api, calls } = fakeApi();
		const manifest = trimmed(['HubPagesShell', 'morePhone'], ['HubPlansPage', 'count4']);
		const { steps } = await loadHubStepRegistry(realManifest());
		const runtime = createHubLiveStrictRuntime({
			api,
			manifest,
			steps,
			actorId: 'actor-1',
			liveState: liveFromHome
		});
		const props = await runtime.resolve({ route: '/plans' });
		expect(typeof props.shell?.morePhone).toBe('function');
		expect(props.views?.plans?.count4).toBe(3);
		expect(calls).toEqual([]);
		// The allowlist derives from the supplied manifest only: this trimmed
		// local-only manifest declares no HTTP requests at all.
		expect(runtime.adapter.declaredRequests).toEqual([]);
	});

	test('without live state the strict resolver rejects with no partial props', async () => {
		const { api, calls } = fakeApi();
		const manifest = trimmed(['HubPagesShell', 'morePhone'], ['HubPlansPage', 'count4']);
		const { steps } = await loadHubStepRegistry(realManifest());
		const runtime = createHubLiveStrictRuntime({ api, manifest, steps, actorId: 'actor-1' });
		const error = await runtime.resolve({ route: '/plans' }).then(
			() => null,
			(caught: unknown) => caught
		);
		expect(error).toBeInstanceOf(HubAssemblyStrictError);
		expect((error as HubAssemblyStrictError).failures).toEqual([
			expect.objectContaining({ prop: 'count4', code: 'LOCAL_INPUT_MISSING' })
		]);
		expect('props' in (error as object)).toBe(false);
		expect(calls).toEqual([]);
	});

	test('real-shaped hub-home response rejects step-wrapper bindings (gap G3, no switching till ready)', async () => {
		const { api, calls } = fakeApi();
		const manifest = trimmed(['HubPagesShell', 'workScope'], ['Home', 'value']);
		const { steps } = await loadHubStepRegistry(realManifest());
		const runtime = createHubLiveStrictRuntime({ api, manifest, steps, actorId: 'actor-1' });
		const error = await runtime.resolve({ route: '/home' }).then(
			() => null,
			(caught: unknown) => caught
		);
		expect(error).toBeInstanceOf(HubAssemblyStrictError);
		expect(calls).toEqual([{ op: 'get', path: '/api/hub-home', query: undefined }]);
	});
});
