import { execFileSync } from 'node:child_process';
import {
	appendFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import type { Receipt, UnitJob } from '../scripts/shared-checks/checkUnitProtocol.types';
import { shareNative, shareQueue } from '../scripts/shared-checks/checkUnitPeer';
import { nativeWorkerLimit } from '../scripts/shared-checks/checkUnitThread';
import { earlyCompare } from '../scripts/shared-checks/TestFactory/checkUnitEarly';
import { sweep } from '../scripts/shared-checks/TestFactory/checkUnitEvents';
import { runSliced } from '../scripts/shared-checks/TestFactory/checkUnitSlices';
import { nativeBatches } from '../scripts/shared-checks/TestFactory/checkUnitBatches';
import { runVitestFiles } from '../scripts/shared-checks/TestFactory/checkUnitFiles';
import { prepareCheckout } from '../scripts/shared-checks/TestFactory/checkUnitPrepare';
import { fixedWorkers } from '../scripts/shared-checks/TestFactory/checkUnitSweep';
import { unitProgress } from '../scripts/shared-checks/TestFactory/checkUnitProgress';
import { runWorkspace } from '../scripts/shared-checks/TestFactory/checkUnitWorkspace';

let root = '';
const temporary = () => (root = realpathSync(mkdtempSync(join(tmpdir(), 'harness-sweep-'))));
afterEach(() => {
	vi.restoreAllMocks();
	delete process.env.HARNESS_UNIT_PEER_HOME;
	rmSync(root, { recursive: true, force: true });
});

const job = (id: string, extra: object = {}) =>
	({ id, files: [], testFile: id + '.test.ts', ...extra }) as unknown as UnitJob;
const row = (id: string, error?: string): Receipt => ({ id, elapsedMs: 1, error });
const none = () => ({ done: 0, total: 0 });
const key = { tree: 'a'.repeat(40), host: 'here', mode: 'units' };

test('a stopped run resumes its confirmed passes and runs everything else again', () => {
	temporary();
	const jobs = ['pass', 'red', 'slow', 'early', 'missing'].map((id) => job(id));
	const first = unitProgress(root, key);
	first.save([row('early')], false);
	first.save([row('pass'), row('red', 'Vitest failed'), row('slow', 'Vitest timed out')], true);
	appendFileSync(first.path, '{"row":{"id":"missing"');
	expect(readFileSync(first.path, 'utf8')).toContain('"early"');
	const next = unitProgress(root, key);
	expect(next.resumed(jobs, false).map((r) => r.id)).toEqual(['pass']);
	expect(unitProgress(root, { ...key, host: 'other' }).resumed(jobs, false)).toEqual([]);
	next.finish(true);
	expect(existsSync(first.path)).toBe(false);
	expect(unitProgress(root, key).resumed(jobs, false)).toEqual([]);
});

test('a finished file is readable while its group runs, and progress counts files and workers', async () => {
	temporary();
	symlinkSync(join(import.meta.dirname, '../node_modules'), join(root, 'node_modules'));
	mkdirSync(join(root, 'test'));
	// The red file ends only once the quick one has been published.
	const marker = join(root, 'published');
	const wait = `const { existsSync } = await import('node:fs'); while (!existsSync(${JSON.stringify(marker)})) await new Promise((done) => setTimeout(done, 100));`;
	for (const [name, code] of [
		['quick', 'expect(1).toBe(1);'],
		['red', `${wait} expect(1).toBe(2);`]
	])
		writeFileSync(
			join(root, 'test', name + '.test.ts'),
			`import { expect, test } from 'vitest';\ntest('case', async () => { ${code} }, 20000);\n`
		);
	writeFileSync(join(root, 'vitest.config.ts'), 'export default {};\n');
	const lines: string[] = [];
	vi.spyOn(process.stderr, 'write').mockImplementation((text) => !!lines.push(String(text)));
	const saved: [string, boolean][] = [];
	const context = {
		workers: 2,
		groups: { done: 0, total: 3 },
		files: { done: 0, total: 9 },
		save: (rows: readonly Receipt[], final: boolean) => {
			saved.push(...rows.map((r): [string, boolean] => [r.id, final]));
			if (rows.some((r) => r.id === 'quick')) writeFileSync(marker, '');
		}
	};
	const jobs = ['quick', 'red'].map((id) => job(id, { testFile: `test/${id}.test.ts` }));
	await sweep.run(context, () => runWorkspace(root, '', jobs, 2));
	expect(saved[0]).toEqual(['quick', false]);
	expect(saved.slice(-2)).toEqual([
		['quick', true],
		['red', true]
	]);
	expect(lines.join('')).toMatch(/files 2\/9, 2 workers \(group 1 of 3\): \d+s, 1 red: red\n$/);
}, 60000);

test('an asked-for worker count is bounded by free memory and cores only', async () => {
	const sample = (gib: number, cores: number) => ({
		home: '/tmp',
		snapshot: async () =>
			({
				status: 'available',
				memoryPressure: 'normal',
				memoryAvailableBytes: gib * 1024 ** 3,
				usableCores: cores,
				cpuAvailableCores: 0
			}) as never
	});
	const ask = (workers: number, gib: number, cores: number, files = 100) =>
		sweep.run({ workers, groups: none(), files: none(), save: () => {} }, () =>
			nativeWorkerLimit(files, {}, sample(gib, cores))
		);
	expect(await ask(8, 64, 8)).toBe(8);
	expect(await ask(32, 64, 8)).toBe(8);
	expect(await ask(8, 7, 8)).toBe(3);
	expect(await ask(8, 1, 8)).toBe(1);
	expect(await ask(8, 64, 8, 2)).toBe(2);
	expect(availableParallelism()).toBeGreaterThan(0);
});

test('a group does not stay at one worker while the computer has room', async () => {
	const counts = [1, 6, 6];
	const slices: [number, number][] = [];
	const jobs = Array.from({ length: 64 }, (_, i) => i);
	const rows = await runSliced(
		jobs,
		async () => counts[Math.min(slices.length, 2)]!,
		async (slice, workers) => (slices.push([slice.length, workers]), slice)
	);
	expect(slices).toEqual([
		[8, 1],
		[24, 6],
		[24, 6],
		[8, 6]
	]);
	expect(rows).toEqual(jobs);
});

test('slow command line files run first in groups of 3, the others in groups of 16', () => {
	const files = [
		...Array.from({ length: 20 }, (_, i) => job(`test/plain-${i}`)),
		...Array.from({ length: 4 }, (_, i) => job(`test/cli-${i}.e2e`)),
		job('packages/hub/test/page.e2e')
	];
	const groups = nativeBatches(files);
	expect(groups.map((group) => group.length)).toEqual([3, 1, 1, 16, 4]);
	expect(
		groups
			.slice(0, 3)
			.flat()
			.every((j) => j.testFile!.endsWith('.e2e.test.ts'))
	).toBe(true);
	expect(groups.flat()).toHaveLength(files.length);
});

test('a full sweep has a fixed worker count and a normal run does not', () => {
	expect(fixedWorkers(undefined, true)).toBe(process.platform === 'darwin' ? 4 : 6);
	expect(fixedWorkers(undefined, false)).toBeUndefined();
	expect(fixedWorkers('2', true)).toBe(2);
	expect(() => fixedWorkers('0')).toThrow('Invalid worker count');
});

test('a checkout is built once per commit, and a failed build stops the run', async () => {
	temporary();
	const git = (...args: string[]) => execFileSync('git', args, { cwd: root });
	git('init', '-q');
	writeFileSync(join(root, '.gitignore'), 'node_modules\ncandidate/\n');
	writeFileSync(join(root, 'package.json'), '{"scripts":{"build":"x"}}');
	const commit = () => {
		git('add', '-A');
		git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x', '--allow-empty');
	};
	commit();
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const failing = async () => ({ status: 1, output: 'no kernel' });
	await expect(prepareCheckout(root, failing)).rejects.toThrow(/build failed[\s\S]*no kernel/);
	const run = vi.fn(async () => ({ status: 0, output: '' }));
	await Promise.all([prepareCheckout(root, run), prepareCheckout(root, run)]);
	await prepareCheckout(root, run);
	expect(run).toHaveBeenCalledTimes(1);
	commit();
	await prepareCheckout(root, run);
	expect(run).toHaveBeenCalledTimes(2);
	// A landing worktree borrows dependencies, but has no compiled outputs of its own.
	const landing = join(root, 'candidate');
	mkdirSync(join(root, 'node_modules'), { recursive: true });
	git('worktree', 'add', '--quiet', '--detach', landing, 'HEAD');
	symlinkSync(join(root, 'node_modules'), join(landing, 'node_modules'), 'dir');
	await prepareCheckout(landing, run);
	await prepareCheckout(landing, run);
	await prepareCheckout(root, run);
	expect(run).toHaveBeenCalledTimes(3);
	expect(run).toHaveBeenLastCalledWith(landing);
});

test('main is scored for a red code file while the run goes on, once each', async () => {
	const asked: string[][] = [];
	let release = () => {};
	const measure = vi.fn(async (_root, _home, input: { rows: readonly Receipt[] }) => {
		asked.push(input.rows.map((r) => r.id));
		await new Promise<void>((done) => (release = done));
		return {} as never;
	});
	const jobs = [job('a'), job('b'), job('c'), job('picture', { testFile: undefined, shot: {} })];
	const early = earlyCompare(
		{ root: '', home: '', base: '', jobs, targets: new Set(), run: async () => [] },
		measure
	);
	early.add([row('a', 'red'), row('b'), row('picture', 'red')]);
	expect(asked).toEqual([['a']]);
	early.add([row('c', 'red'), row('a', 'red')]);
	release();
	await vi.waitFor(() => expect(asked).toEqual([['a'], ['c']]));
	release();
	await early.settled();
	expect(measure).toHaveBeenCalledTimes(2);
});

test('a sweep asks a peer that can for its fixed count, and an old peer as before', async () => {
	temporary();
	vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
	for (const supports of [true, false]) {
		const log = join(root, `asked-${supports}`);
		const script = join(root, `peer-${supports}.mjs`);
		writeFileSync(
			script,
			`import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
console.log(JSON.stringify({ pin: 'pin', native: true, sweep: ${supports}, trial: false }));
createInterface({ input: process.stdin }).on('line', (line) => {
	appendFileSync(${JSON.stringify(log)}, line);
	const asked = JSON.parse(line);
	console.log(JSON.stringify((asked.ids ?? asked).map((id) => ({ id, elapsedMs: 1 }))));
});
`
		);
		const context = { workers: 6, groups: none(), files: none(), save: () => {} };
		await sweep.run(context, () =>
			shareNative('pin', [[job('one')]], { node: 'other', command: [process.execPath, script] })
		);
		expect(JSON.parse(readFileSync(log, 'utf8'))).toEqual(
			supports ? { ids: ['one'], sweep: true } : ['one']
		);
	}
});

/** A peer that answers the greeting, then `answers` requests, then drops out. */
function peer(answers: number) {
	const script = join(root, 'peer.mjs');
	writeFileSync(
		script,
		`import { createInterface } from 'node:readline';
let left = ${answers};
console.log(JSON.stringify({ pin: 'pin', native: true, slots: 1, trial: false }));
createInterface({ input: process.stdin }).on('line', (line) => {
	if (!left--) process.exit(1);
	console.log(JSON.stringify(JSON.parse(line).map((id) => ({ id, elapsedMs: 1 }))));
});
`
	);
	return { node: 'other', command: [process.execPath, script] };
}

test('a computer that drops out leaves its test groups to this one', async () => {
	temporary();
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const queue = [[job('one')], [job('two')], [job('three')]];
	const rows = await shareNative('pin', queue, peer(1));
	expect(rows.map((r) => [r.id, r.host])).toEqual([['one', 'other']]);
	expect(queue.map((group) => group[0]!.id)).toEqual(['two', 'three']);
});

test('a computer that drops out leaves its pictures to this one', async () => {
	temporary();
	writeFileSync(join(root, 'unit-peer.json'), JSON.stringify(peer(0)));
	process.env.HARNESS_UNIT_PEER_HOME = root;
	const queue = ['one', 'two'].map((id) => job(id, { testFile: undefined, shot: {} }));
	const rows: Receipt[] = [];
	await shareQueue('pin', false, queue, [], rows);
	expect(rows).toEqual([]);
	expect(queue.map((j) => j.id).sort()).toEqual(['one', 'two']);
});

test('a run with no code test files does not build the checkout', async () => {
	const root = mkdtempSync(join(tmpdir(), 'units-nothing-'));
	try {
		writeFileSync(join(root, 'package.json'), '{"scripts":{"build":"exit 1"}}');
		await expect(runVitestFiles(root, [])).resolves.toEqual([]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
