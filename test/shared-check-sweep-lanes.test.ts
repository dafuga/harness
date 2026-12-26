import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import type { UnitJob } from '../scripts/shared-checks/checkUnitProtocol.types';
import { shareNative } from '../scripts/shared-checks/checkUnitPeer';
import { runWorkspace } from '../scripts/shared-checks/TestFactory/checkUnitWorkspace';
import { slowLanes } from '../scripts/shared-checks/TestFactory/checkUnitBatches';
import { sweep } from '../scripts/shared-checks/TestFactory/checkUnitEvents';
import { runVitestFiles } from '../scripts/shared-checks/TestFactory/checkUnitFiles';

const busy = vi.hoisted(() => ({ now: 0, peaks: [] as number[], files: [] as string[] }));
vi.mock('../scripts/shared-checks/TestFactory/checkUnitWorkerCount', () => ({
	nativeWorkerLimit: async (files: number) => Math.min(6, files),
	nativeVitestArgs: async () => []
}));
vi.mock('../scripts/shared-checks/TestFactory/checkUnitWorkspace', () => ({
	runWorkspace: vi.fn(async (_root: string, _workspace: string, jobs: UnitJob[], cap: number) => {
		const workers = Math.min(cap, jobs.length);
		busy.peaks.push((busy.now += workers));
		await new Promise((done) => setTimeout(done, 20));
		busy.now -= workers;
		busy.files.push(...jobs.map((job) => job.id));
		return jobs.map((job) => ({ id: job.id, elapsedMs: 1 }));
	})
}));

let root = '';
afterEach(() => {
	vi.restoreAllMocks();
	busy.peaks.length = busy.files.length = 0;
	rmSync(root, { recursive: true, force: true });
});
const job = (id: string) => ({ id, files: [], testFile: id + '.test.ts' }) as unknown as UnitJob;

test('slow groups run side by side so that every worker has a file', async () => {
	root = mkdtempSync(join(tmpdir(), 'harness-lanes-'));
	expect([slowLanes(6), slowLanes(4), slowLanes(1)]).toEqual([[3, 3], [3, 1], [1]]);
	const jobs = [
		...Array.from({ length: 12 }, (_, i) => job(`slow-${i}.e2e`)),
		...Array.from({ length: 16 }, (_, i) => job(`plain-${i}`))
	];
	const rows = await runVitestFiles(root, jobs);
	expect(rows).toHaveLength(28);
	expect(Math.max(...busy.peaks)).toBe(6);
	expect(busy.peaks.slice(0, 2)).toEqual([3, 6]);
	expect(busy.files.slice(0, 12).every((id) => id.startsWith('slow-'))).toBe(true);
});

test('a sweep hands the other computer two slow groups and takes both back if it drops', async () => {
	root = mkdtempSync(join(tmpdir(), 'harness-lanes-'));
	const script = join(root, 'peer.mjs');
	const log = join(root, 'asked');
	writeFileSync(
		script,
		`import { writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
console.log(JSON.stringify({ pin: 'pin', native: true, sweep: true, trial: false }));
createInterface({ input: process.stdin }).on('line', (line) => {
	writeFileSync(${JSON.stringify(log)}, line);
	process.exit(1);
});
`
	);
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const queue = [[job('a.e2e')], [job('b.e2e')], [job('c')]];
	const none = { done: 0, total: 0 };
	await sweep.run({ workers: 6, groups: none, files: none, save: () => {} }, () =>
		shareNative('pin', queue, { node: 'other', command: [process.execPath, script] })
	);
	expect(JSON.parse(readFileSync(log, 'utf8')).ids).toEqual(['a.e2e', 'b.e2e']);
	expect(queue.map((group) => group.at(0)?.id)).toEqual(['a.e2e', 'b.e2e', 'c']);
});

test('ordinary workspaces refill free slots without exceeding the caller limit', async () => {
	root = mkdtempSync(join(tmpdir(), 'harness-lanes-'));
	const jobs = ['a', 'b', 'c', 'd', 'e', 'f'].map((name) => job('packages/' + name + '/unit'));
	const rows = await runVitestFiles(root, jobs, () => 3);
	expect(busy.peaks).toEqual([1, 2, 3, 3, 3, 3]);
	expect(rows.map((row) => row.id).sort()).toEqual(jobs.map((item) => item.id));
});

test('a second batch in one workspace waits while another workspace can start', async () => {
	root = mkdtempSync(join(tmpdir(), 'harness-lanes-'));
	const jobs = [
		...Array.from({ length: 17 }, (_, i) => job('packages/a/' + i)),
		job('packages/b/unit')
	];
	const rows = await runVitestFiles(root, jobs);
	expect(busy.peaks).toEqual([5, 6, 2]);
	expect(rows).toHaveLength(jobs.length);
});

test('two large workspaces split six workers and reply in request order', async () => {
	root = mkdtempSync(join(tmpdir(), 'harness-lanes-'));
	const jobs = ['a', 'b'].flatMap((name) =>
		Array.from({ length: 8 }, (_, i) => job('packages/' + name + '/' + i))
	);
	let finishFirst!: () => void;
	const first = new Promise<void>((resolve) => {
		finishFirst = resolve;
	});
	const shares: number[] = [];
	vi.mocked(runWorkspace)
		.mockImplementationOnce(async (_, __, batch, workers) => {
			shares.push(workers);
			await first;
			return batch.map(({ id }) => ({ id, elapsedMs: 2 }));
		})
		.mockImplementationOnce(async (_, __, batch, workers) => {
			shares.push(workers);
			setTimeout(finishFirst, 0);
			return batch.map(({ id }) => ({ id, elapsedMs: 1 }));
		});
	const rows = await runVitestFiles(root, jobs);
	expect(shares).toEqual([3, 3]);
	expect(rows.map(({ id }) => id)).toEqual(jobs.map(({ id }) => id));
});

test('a failed workspace drains admitted siblings before reporting the error', async () => {
	root = mkdtempSync(join(tmpdir(), 'harness-lanes-'));
	vi.mocked(runWorkspace).mockRejectedValueOnce(new Error('runner failed'));
	const jobs = ['a', 'b', 'c'].map((name) => job('packages/' + name + '/unit'));
	await expect(runVitestFiles(root, jobs, () => 2)).rejects.toThrow('runner failed');
	expect(busy.files).toEqual([jobs.at(1)?.id]);
	expect(busy.now).toBe(0);
});

test('one slow file leaves room for independent tests but locks its own workspace', async () => {
	root = mkdtempSync(join(tmpdir(), 'harness-lanes-'));
	const jobs = [
		job('slow.e2e'),
		job('plain'),
		...Array.from({ length: 5 }, (_, i) => job('packages/b/' + i))
	];
	const rows = await runVitestFiles(root, jobs, () => 4);
	expect(busy.peaks).toEqual([1, 4, 4]);
	expect(rows.map(({ id }) => id)).toEqual(jobs.map(({ id }) => id));
});

test('a queued slow group keeps priority when the worker budget is uneven', async () => {
	root = mkdtempSync(join(tmpdir(), 'harness-lanes-'));
	const jobs = [
		...Array.from({ length: 7 }, (_, i) => job('slow-' + i + '.e2e')),
		job('packages/b/unit')
	];
	const rows = await runVitestFiles(root, jobs, () => 4);
	expect(busy.peaks).toEqual([3, 4, 2, 3]);
	expect(busy.files.slice(0, 6)).toEqual(jobs.slice(0, 6).map(({ id }) => id));
	expect(rows).toHaveLength(jobs.length);
});

test('six slots admit six workspaces before assigning a second worker to any', async () => {
	root = mkdtempSync(join(tmpdir(), 'harness-lanes-'));
	const jobs = ['a', 'b', 'c', 'd', 'e', 'f'].flatMap((name) =>
		Array.from({ length: 4 }, (_, i) => job('packages/' + name + '/' + i))
	);
	const rows = await runVitestFiles(root, jobs);
	expect(busy.peaks).toEqual([1, 2, 3, 4, 5, 6]);
	expect(rows.map(({ id }) => id)).toEqual(jobs.map(({ id }) => id));
});
