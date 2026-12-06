import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { concurrencyFixture } from './shared-check-concurrency.fixture';
import { fixture, git, submit } from './shared-checks.fixture';

function requestId(repo: string, commit: string): string {
	const rows = git(
		repo,
		'for-each-ref',
		'--format=%(objectname) %(refname:strip=3)',
		'refs/harness/queued-checks'
	);
	return (
		rows
			.split('\n')
			.find((row) => row.startsWith(`${commit} `))
			?.split(' ')[1] ?? ''
	);
}

function summarizeEvents(log: string): { maxActive: number; starts: string[] } {
	let active = 0;
	let maxActive = 0;
	const starts: string[] = [];
	for (const line of log.trim().split('\n')) {
		const [kind, variant] = line.split(':');
		if (kind === 'start') {
			active += 1;
			maxActive = Math.max(maxActive, active);
			starts.push(variant);
		} else if (kind === 'end') {
			active -= 1;
		}
	}
	return { maxActive, starts };
}

const releaseSlotScript = `
	import { CheckQueue } from ${JSON.stringify(resolve('scripts/shared-checks/checkQueue.ts'))};
	import { workCheckQueue } from ${JSON.stringify(resolve('scripts/shared-checks/checkWorker.ts'))};
	const [home, repo, first, second, third] = process.argv.slice(1);
	const queue = new CheckQueue(home);
	const started = [];
	const gates = new Map();
	const abort = new AbortController();
	const run = (candidate) => new Promise((resolveRun) => {
		started.push(candidate.commit);
		gates.set(candidate.commit, () => resolveRun({ status: 'passed', checks: [], elapsedMs: 1, tree: candidate.commit }));
	});
	const waitFor = async (fn) => {
		const deadline = Date.now() + 5000;
		while (!fn() && Date.now() < deadline) await Bun.sleep(20);
		if (!fn()) throw new Error('Timed out waiting for expected state');
	};
	try {
		queue.add({ id: 'req-normal-1', repo, commit: first, item: 'n1', release: false, exact: true, priority: 'normal' });
		const w1 = workCheckQueue(queue, { run, note: async () => {}, signal: abort.signal });
		await waitFor(() => started.includes(first));
		queue.add({ id: 'req-release-urgent', repo, commit: second, item: 'r1', release: true, exact: true, priority: 'urgent' });
		queue.add({ id: 'req-normal-2', repo, commit: third, item: 'n2', release: false, exact: true, priority: 'normal' });
		const w2 = workCheckQueue(queue, { run, note: async () => {}, signal: abort.signal });
		await Bun.sleep(900);
		const duringNormal = [...started];
		await w2;
		gates.get(first)();
		await w1;
		const w3 = workCheckQueue(queue, { run, note: async () => {}, signal: abort.signal });
		await waitFor(() => started.includes(second));
		const w4 = workCheckQueue(queue, { run, note: async () => {}, signal: abort.signal });
		await Bun.sleep(900);
		const duringRelease = [...started];
		await w4;
		gates.get(second)();
		await w3;
		const w5 = workCheckQueue(queue, { run, note: async () => {}, signal: abort.signal });
		await waitFor(() => started.includes(third));
		gates.get(third)();
		await w5;
		console.log(JSON.stringify({ duringNormal, duringRelease, final: started }));
	} finally {
		abort.abort();
		for (const release of gates.values()) release();
		queue.close();
	}
`;

test('5 concurrent requests run at most 2 concurrently, queue the rest FIFO, and run urgent first', async () => {
	const inputs = concurrencyFixture();
	const [c1, c2, c3, c4, c5] = inputs.commits;
	const submissions: Promise<unknown>[] = [];
	try {
		const p1 = submit(inputs, c1, 'item01', { exact: true });
		const p2 = submit(inputs, c2, 'item02', { exact: true });
		submissions.push(p1, p2);
		await expect
			.poll(
				() =>
					existsSync(join(inputs.traceDir, 'active-c1')) &&
					existsSync(join(inputs.traceDir, 'active-c2')),
				{ timeout: 15_000 }
			)
			.toBe(true);
		const p3 = submit(inputs, c3, 'item03', { exact: true, priority: 'normal' });
		submissions.push(p3);
		await expect.poll(() => requestId(inputs.repo, c3), { timeout: 10_000 }).not.toBe('');
		const p4 = submit(inputs, c4, 'item04', { exact: true, priority: 'normal' });
		submissions.push(p4);
		await expect.poll(() => requestId(inputs.repo, c4), { timeout: 10_000 }).not.toBe('');
		const p5 = submit(inputs, c5, 'item05', { exact: true, priority: 'urgent' });
		submissions.push(p5);
		await expect.poll(() => requestId(inputs.repo, c5), { timeout: 10_000 }).not.toBe('');

		const activeNow = readdirSync(inputs.traceDir)
			.filter((name) => name.startsWith('active-'))
			.sort();
		expect(activeNow).toEqual(['active-c1', 'active-c2']);
		unlinkSync(inputs.holdFile);

		const results = await Promise.all([p1, p2, p3, p4, p5]);
		expect(results.map(({ code }) => code)).toEqual([0, 0, 0, 0, 0]);
		const { maxActive, starts } = summarizeEvents(
			readFileSync(join(inputs.traceDir, 'events.log'), 'utf8')
		);
		expect(maxActive).toBe(2);
		expect(starts.slice(2)).toEqual(['c5', 'c3', 'c4']);
	} finally {
		if (existsSync(inputs.holdFile)) unlinkSync(inputs.holdFile);
		await Promise.allSettled(submissions);
		rmSync(inputs.folder, { recursive: true, force: true });
	}
}, 120_000);

test('a --release check counts as 2 slots and runs exclusively without starvation', () => {
	const inputs = fixture();
	try {
		const out = execFileSync(
			'bun',
			[
				'-e',
				releaseSlotScript,
				join(inputs.home, 'checks'),
				inputs.repo,
				inputs.first,
				inputs.second,
				inputs.failing
			],
			{ encoding: 'utf8', timeout: 30_000 }
		);
		expect(JSON.parse(out)).toEqual({
			duringNormal: [inputs.first],
			duringRelease: [inputs.first, inputs.second],
			final: [inputs.first, inputs.second, inputs.failing]
		});
	} finally {
		rmSync(inputs.folder, { recursive: true, force: true });
	}
}, 40_000);
