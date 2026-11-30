import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { admitResourceHost } from '../../src/services/execution-runtimes/resource-placement/admitResourceHost';
import { host, runner, snapshot, work } from '../support/resourcePlacementFixture';
import type {
	ResourceCandidate,
	ResourceReservation
} from '../../src/core/execution-runtimes/resourcePlacementTypes';

const UNIT = 'function.execution-runtimes-admit-resource-host';

function candidate(changes: Partial<ResourceCandidate> = {}): ResourceCandidate {
	return { node: 'a', fits: true, score: 1, role: 'runner', status: 'ok', reasons: [], ...changes };
}

function admit(
	h: ReturnType<typeof host>,
	w: ReturnType<typeof work>,
	c: ResourceCandidate = candidate(),
	reservations: ResourceReservation[] = []
): string | null {
	return admitResourceHost(h, w, c, reservations);
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]): void {
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: 'admitResourceHost',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

test('admits a healthy host with capacity', () => {
	const plain = admit(host('a', 'runner'), work());
	const repo = admit(
		host('a', 'runner', { runner: runner({ repoPaths: ['/fake/repo'] }) }),
		work({ repo: '/fake/repo', project: 'unknown' })
	);
	expect(plain).toBeNull();
	expect(repo).toBeNull();
	record('admits', [
		{ name: 'default work on healthy host', input: { node: 'a' }, output: plain },
		{ name: 'explicit repo path', input: { repo: '/fake/repo' }, output: repo }
	]);
});

test('due work honours the requested computer and protects the shared box', () => {
	const otherNode = admit(
		host('a', 'runner', { runner: null }),
		work({ due: true, requestedNode: 'b' })
	);
	const sharedHeavy = admit(host('a', 'shared'), work({ due: true, light: false }));
	const sharedLight = admit(host('a', 'shared'), work({ due: true, light: true }));
	const notDue = admit(host('a', 'runner'), work({ due: false, requestedNode: 'b' }));
	expect(otherNode).toBe('not the requested computer (b)');
	expect(sharedHeavy).toBe('shared box is reserved for light work');
	expect(sharedLight).toBeNull();
	expect(notDue).toBeNull();
	record('due-gates', [
		{ name: 'due work for another computer', input: { requestedNode: 'b' }, output: otherNode },
		{ name: 'due heavy work on shared box', input: { light: false }, output: sharedHeavy },
		{ name: 'due light work on shared box', input: { light: true }, output: sharedLight },
		{ name: 'not due work for another computer', input: { due: false }, output: notDue }
	]);
});

test('a missing or disabled launcher is explained', () => {
	const noRunner = admit(host('a', 'runner', { runner: null }), work());
	const disabled = admit(host('a', 'runner', { runner: runner({ enabled: false }) }), work());
	const offline = admit(
		host('a', 'runner', { runner: null }),
		work(),
		candidate({ status: 'offline' })
	);
	const noSnapshot = admit(host('a', 'runner', { runner: null, snapshot: null }), work());
	expect(noRunner).toBe('launcher disabled');
	expect(disabled).toBe('launcher disabled');
	expect(offline).toBe('no fresh machine sample');
	expect(noSnapshot).toBe('no fresh machine sample');
	record('disabled', [
		{ name: 'runner missing with fresh sample', input: { runner: null }, output: noRunner },
		{ name: 'runner disabled', input: { enabled: false }, output: disabled },
		{ name: 'offline candidate', input: { status: 'offline' }, output: offline },
		{ name: 'no snapshot', input: { snapshot: null }, output: noSnapshot }
	]);
});

test('disk, quota and Codex pause holds block in order', () => {
	const disk = admit(
		host('a', 'runner', { runner: runner({ diskHold: 'disk low', quotaHolds: { claude: 'x' } }) }),
		work()
	);
	const quota = admit(
		host('a', 'runner', { runner: runner({ quotaHolds: { claude: 'limit' } }) }),
		work()
	);
	const paused = host('a', 'runner', { runner: runner({ codexPaused: true }) });
	const codex = admit(paused, work({ cli: 'codex' }));
	const claude = admit(paused, work());
	expect(disk).toBe('disk low');
	expect(quota).toBe('claude quota exhausted');
	expect(codex).toBe('Codex paused');
	expect(claude).toBeNull();
	record('runner-holds', [
		{ name: 'disk hold wins over quota', input: { diskHold: 'disk low' }, output: disk },
		{ name: 'claude quota hold', input: { quota: 'claude' }, output: quota },
		{ name: 'codex work while paused', input: { cli: 'codex' }, output: codex },
		{ name: 'claude work while codex paused', input: { cli: 'claude' }, output: claude }
	]);
});

test('unknown repositories block', () => {
	const h = host('a', 'runner');
	const explicit = admit(h, work({ repo: '/fake/other' }));
	const unknown = admit(h, work({ project: 'Nope' }));
	const nullProject = admit(h, work({ project: null }));
	const upper = admit(h, work({ project: 'HARNESS' }));
	expect(explicit).toBe('explicit repo path unavailable');
	expect(unknown).toBe('no repo for Nope');
	expect(nullProject).toBe('no repo for null');
	expect(upper).toBeNull();
	record('repo-holds', [
		{ name: 'explicit repo not on runner', input: { repo: '/fake/other' }, output: explicit },
		{ name: 'unknown project', input: { project: 'Nope' }, output: unknown },
		{ name: 'null project', input: { project: null }, output: nullProject },
		{ name: 'project match is case-insensitive', input: { project: 'HARNESS' }, output: upper }
	]);
});

test('a non-fitting candidate returns its last reason', () => {
	const h = host('a', 'runner');
	const last = admit(h, work(), candidate({ fits: false, reasons: ['first', 'last one'] }));
	const none = admit(h, work(), candidate({ fits: false, reasons: [] }));
	expect(last).toBe('last one');
	expect(none).toBe('does not fit');
	record('fit-hold', [
		{ name: 'reasons present', input: { reasons: ['first', 'last one'] }, output: last },
		{ name: 'no reasons', input: { reasons: [] }, output: none }
	]);
});

test('active plus reserved sessions are capped per node', () => {
	const h = host('a', 'runner', { runner: runner({ activeSessions: 1, maxConcurrent: 2 }) });
	const full = admit(h, work(), candidate(), [
		{ node: 'a', project: 'harness' },
		{ node: 'b', project: 'harness' }
	] as ResourceReservation[]);
	const free = admit(h, work(), candidate(), [
		{ node: 'b', project: 'harness' }
	] as ResourceReservation[]);
	expect(full).toBe('2/2 sessions running or reserved');
	expect(free).toBeNull();
	record('capacity', [
		{ name: 'active plus node reservation reach cap', input: { reservedHere: 1 }, output: full },
		{ name: 'reservation on another node', input: { reservedElsewhere: 1 }, output: free }
	]);
});

test('non-home work is limited by load, session and CPU budgets', () => {
	const base = {
		maxConcurrent: 10,
		homeProjects: ['Harbor'],
		otherMax: 2,
		otherCores: 2,
		otherCpuPercent: 0,
		otherLoadLimitCores: 5
	};
	const load = admit(
		host('a', 'runner', { runner: runner(base), snapshot: snapshot({ cpuAvailableCores: 5 }) }),
		work()
	);
	const sessions = admit(
		host('a', 'runner', { runner: runner({ ...base, otherActiveSessions: 1 }) }),
		work(),
		candidate(),
		[
			{ node: 'a', project: 'harness' },
			{ node: 'a', project: 'harbor' }
		] as ResourceReservation[]
	);
	const cpuHigh = admit(
		host('a', 'runner', { runner: runner({ ...base, otherCpuPercent: 150 }) }),
		work()
	);
	const cpuOk = admit(
		host('a', 'runner', { runner: runner({ ...base, otherCpuPercent: 100 }) }),
		work()
	);
	const home = admit(
		host('a', 'runner', {
			runner: runner({ ...base, otherActiveSessions: 5, otherCpuPercent: 500 })
		}),
		work({ project: 'harbor' })
	);
	expect(load).toBe('load too high for non-harbor work');
	expect(sessions).toBe('2/2 non-harbor sessions running or reserved');
	expect(cpuHigh).toBe('non-harbor work at 150% of 2 cores');
	expect(cpuOk).toBeNull();
	expect(home).toBeNull();
	record('non-home-cap', [
		{ name: 'load at limit', input: { cpuAvailableCores: 5 }, output: load },
		{ name: 'non-harbor sessions at cap', input: { otherActiveSessions: 1 }, output: sessions },
		{ name: 'non-harbor cpu over budget', input: { otherCpuPercent: 150 }, output: cpuHigh },
		{ name: 'non-harbor cpu at budget', input: { otherCpuPercent: 100 }, output: cpuOk },
		{ name: 'harbor work bypasses caps', input: { project: 'harbor' }, output: home }
	]);
});
