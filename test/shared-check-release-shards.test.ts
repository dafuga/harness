import type { TestSpecification, Vitest } from 'vitest/node';
import { scripts } from '../package.json';
import { ReleaseSequencer } from '../vitest.config';
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { checkSteps, planCheck } from '../scripts/run-checks';
import { createTempDirectory } from './support/temporary';
import { planReleaseShards } from '../scripts/shared-checks/checkReleasePlan';
import type { ReleaseRun } from '../scripts/shared-checks/checkRelease.types';
import { runReleaseShards } from '../scripts/shared-checks/checkReleaseShards';
import type { CheckAttempt, CheckSnapshot } from '../scripts/shared-checks/checkExecution.types';
import type { CheckObservation, SharedCheck } from '../scripts/shared-checks/sharedCheck.types';
import type { Scenario } from './shared-check-release-shards.types';

const matrix = planCheck([]);
const factory: SharedCheck = { id: 'test-factory:Tasks:mock', command: ['bun', 'mock'] };
const checks: SharedCheck[] = [
	factory,
	...matrix.steps.map((id) => ({ id, command: ['bun', ...matrix.command(id)] }))
];
let directory: string;

beforeAll(async () => {
	directory = await createTempDirectory('release-shards-');
	const git = (...args: string[]) => execFileSync('git', args, { cwd: directory });
	git('init', '-q');
	git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'x');
});
afterAll(() => rmSync(directory, { recursive: true, force: true }));

const attempt = (status: CheckAttempt['status'], id: string, extra = {}) =>
	({
		status,
		durationMs: 5,
		survivors: [],
		log: { path: `${id}.log` },
		...extra
	}) as unknown as CheckAttempt;

async function release(scenario: Scenario = {}, shared = false) {
	const { fails, extra, noCheckout, satisfied, signal, onRun } = scenario;
	const setup = { now: 0, peak: 0 };
	const observed: CheckObservation[] = [];
	const saved: string[] = [];
	const ran: string[] = [];
	const load = { now: 0, peak: 0 };
	const contents = new WeakMap<CheckSnapshot, string[]>();
	const run: ReleaseRun = {
		plan: { mode: 'release', checks },
		satisfied: satisfied ?? new Map(),
		signal: signal ?? new AbortController().signal,
		cache: { save: ({ id }: SharedCheck) => void saved.push(id) },
		observed,
		claims: shared
			? { room: async () => true, taken: () => new Set(), claim: () => true, pollMs: 1 }
			: undefined,
		open: async (own, start) => {
			if (shared) {
				setup.peak = Math.max(setup.peak, ++setup.now);
				await new Promise((resolve) => setTimeout(resolve, 10));
				setup.now--;
			}
			const ids = own.map(({ id }) => id);
			if (noCheckout && ids.includes(noCheckout)) throw new Error('Disk is full.');
			const snapshot = { directory } as CheckSnapshot;
			contents.set(snapshot, ids);
			await start(snapshot);
		},
		invoke: async (snapshot, check) => {
			load.peak = Math.max(load.peak, ++load.now);
			ran.push([check.id, ...check.command.slice(-1)].join(' '));
			onRun?.(check);
			await new Promise((done) => setTimeout(done, 2));
			load.now--;
			return fails?.(check, contents.get(snapshot)!)
				? attempt('failed', check.id, extra)
				: attempt('passed', check.id);
		}
	};
	const failed = await runReleaseShards(run);
	const verdict = Object.fromEntries(observed.map((o) => [o.id, o.verdict ?? 'passed']));
	return { failed, observed, saved, ran, verdict, peak: load.peak, preparing: setup.peak };
}
const all = checks.map(({ id }) => id);
const others = (...ids: string[]) => all.filter((id) => !ids.includes(id)).sort();

test('report every release check once, with the long suites in slices', () => {
	const reported = planReleaseShards(checks).flatMap(({ steps }) =>
		steps.filter((step) => step.reported).map(({ check }) => check)
	);
	const long = { 'test:unit': 4, 'test:e2e': 8 };
	for (const [id, count] of Object.entries(long))
		expect(
			reported.filter((check) => check.id === id).map(({ command }) => command.at(-1))
		).toEqual(Array.from({ length: count }, (_, index) => `--shard=${index + 1}/${count}`));
	const short = reported.map(({ id }) => id).filter((id) => !(id in long));
	expect(short.sort()).toEqual(others(...Object.keys(long)));
	expect(checkSteps.every((id) => reported.some((check) => check.id === id))).toBe(true);
});

test('run at the same time and pass with one observation per check in plan order', async () => {
	const { failed, observed, saved, peak } = await release();
	expect(failed).toBeUndefined();
	expect(observed.map(({ id }) => id)).toEqual(all);
	expect(observed.every(({ source, verdict }) => source === 'executed' && !verdict)).toBe(true);
	expect([...saved].sort()).toEqual([...all].sort());
	expect(peak).toBe(planReleaseShards(checks).length);
});

test('keep every other verdict when checks in different shards fail', async () => {
	const bad = ['check:verification-forwards', 'check:hub', factory.id];
	const { failed, verdict, saved, observed } = await release({
		fails: ({ id }) => bad.includes(id)
	});
	expect(observed).toHaveLength(all.length);
	expect(
		Object.keys(verdict)
			.filter((id) => verdict[id] === 'failed')
			.sort()
	).toEqual(bad.sort());
	expect([...saved].sort()).toEqual(others(...bad));
	expect(failed?.detail).toContain(`3 of ${all.length} checks did not pass.`);
	for (const id of bad) expect(failed?.detail).toContain(`${id} failed. Log: ${id}.log`);
	expect(bad).toContain(failed?.check?.id);
});

test('fail test:e2e when one slice fails, after every slice ran', async () => {
	const { failed, verdict, saved, ran, observed } = await release({
		fails: ({ id, command }) => id === 'test:e2e' && command.at(-1) === '--shard=3/8'
	});
	expect(ran.filter((line) => line.startsWith('test:e2e'))).toHaveLength(8);
	expect(verdict['test:e2e']).toBe('failed');
	expect(observed.find(({ id }) => id === 'test:e2e')?.shardLogs).toHaveLength(8);
	expect([...saved].sort()).toEqual(others('test:e2e'));
	// The base rerun must use the whole check, not one slice.
	expect(failed?.check?.command.at(-1)).toBe('test:e2e');
});

test('mark checks that need a broken build as not run and finish the other shards', async () => {
	const { failed, verdict, observed } = await release({
		fails: ({ id }, shard) => id === 'build' && shard.includes('check:hub')
	});
	expect(verdict['check:hub']).toBe('blocked');
	expect(observed.find(({ id }) => id === 'check:hub')?.source).toBe('not-run');
	expect(Object.values(verdict).filter((status) => status === 'passed')).toHaveLength(
		all.length - 1
	);
	expect(failed?.detail).toContain('check:hub not run: build failed.');
});

test('report a lost checkout and unsafe cleanup without losing other shards', async () => {
	const lost = await release({ noCheckout: 'check:desktop' });
	expect(lost.verdict['check:desktop']).toBe('blocked');
	expect([...lost.saved].sort()).toEqual(others('check:desktop'));
	expect(lost.failed?.detail).toContain('check:desktop not run: Disk is full.');
	const unsafe = await release({
		fails: ({ id }) => id === 'lint',
		extra: { survivors: [{ pid: 1 }] }
	});
	expect(unsafe.failed?.kind).toBe('unsafe-cleanup');
	expect(unsafe.verdict['check:kernel']).toBe('blocked');
	expect(unsafe.verdict['check:hub']).toBe('passed');
});

test('reuse finished checks but rebuild what a remaining check needs', async () => {
	const open = new Set(['check:hub']);
	const satisfied = new Map(
		all.filter((id) => !open.has(id)).map((id) => [id, { id, source: 'local-cache' as const }])
	);
	const { failed, ran, observed, saved } = await release({ satisfied });
	expect(failed).toBeUndefined();
	expect(ran.map((line) => line.split(' ')[0])).toEqual(['build:kernel', 'build', 'check:hub']);
	expect(observed.map(({ id }) => id)).toEqual(all);
	expect(saved).toEqual(['check:hub']);
});

test('stop and reject when the request is cancelled', async () => {
	const stop = new AbortController();
	const run = release({
		signal: stop.signal,
		onRun: ({ id }) => id === 'build:kernel' && stop.abort(new Error('cancelled'))
	});
	await expect(run).rejects.toThrow('cancelled');
});

test('release E2E slices separate costly files and cover the same paths on every host', async () => {
	const files = [
		...(scripts['test:e2e'].match(/test\/[\w./-]+\.e2e\.test\.ts/g) ?? []),
		'test/new.e2e.test.ts'
	];
	const slices: string[][] = [];
	for (let index = 1; index <= 8; index++) {
		const root = index % 2 ? '/mac' : '/nuc';
		const sequencer = new ReleaseSequencer({
			config: { root, shard: { index, count: 8 } }
		} as Vitest);
		const specs = files
			.reverse()
			.map((path) => ({ moduleId: root + '/' + path }) as TestSpecification);
		const selected = await sequencer.shard(specs);
		slices.push(selected.map((file) => file.moduleId.slice(root.length + 1)));
	}
	expect(slices.flat().sort()).toEqual(files.sort());
	expect(slices[1]).toContain('test/game-cli.e2e.test.ts');
	expect(slices.every((slice) => slice.length > 0)).toBe(true);
	const heaviest = ['cli', 'game-cli', 'budget-performance', 'loop'].map((name) =>
		slices.findIndex((slice) => slice.includes('test/' + name + '.e2e.test.ts'))
	);
	expect(new Set(heaviest).size).toBe(4);
});

test('shared parts leave the next claim free until setup starts running checks', async () => {
	const result = await release({ noCheckout: 'check:hub' }, true);
	expect(result.preparing).toBe(1);
	expect(result.verdict['check:hub']).toBe('blocked');
	expect(result.verdict['test:e2e']).toBe('passed');
});
