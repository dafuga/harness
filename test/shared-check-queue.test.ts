import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { fixture } from './shared-checks.fixture';

const urgentBehindFourNormalsScript = `
	import { execFileSync } from 'node:child_process';
	import { CheckQueue } from ${JSON.stringify(resolve('scripts/shared-checks/checkQueue.ts'))};
	import { workCheckQueue } from ${JSON.stringify(resolve('scripts/shared-checks/checkWorker.ts'))};
	const [home, repo] = process.argv.slice(1);
	const queue = new CheckQueue(home);
	const labels = ['a1', 'a2', 'n1', 'n2', 'n3', 'n4', 'u1'];
	const commits = labels.map((label) => execFileSync(
		'git',
		['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.invalid', 'commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', label],
		{ encoding: 'utf8' }
	).trim());
	const labelByCommit = new Map(commits.map((commit, i) => [commit, labels[i]]));
	const started = [];
	const gates = new Map();
	const abort = new AbortController();
	const run = (candidate) => new Promise((resolveRun) => {
		const id = candidate.commit;
		started.push(labelByCommit.get(id));
		gates.set(id, () => resolveRun({ status: 'passed', checks: [], elapsedMs: 1, tree: id }));
	});
	const waitFor = async (fn) => {
		const deadline = Date.now() + 5000;
		while (!fn() && Date.now() < deadline) await Bun.sleep(20);
		if (!fn()) throw new Error('Timed out waiting for expected state');
	};
	try {
		queue.add({ id: 'active-1', repo, commit: commits[0], item: 'a1', release: false, exact: true, priority: 'normal' });
		const w1 = workCheckQueue(queue, { run, note: async () => {}, signal: abort.signal, coalesceMs: 0 });
		await waitFor(() => started.includes('a1'));
		queue.add({ id: 'active-2', repo, commit: commits[1], item: 'a2', release: false, exact: true, priority: 'normal' });
		const w2 = workCheckQueue(queue, { run, note: async () => {}, signal: abort.signal, coalesceMs: 0 });
		await waitFor(() => started.includes('a2'));
		for (let i = 2; i <= 5; i += 1) {
			queue.add({ id: 'normal-' + i, repo, commit: commits[i], item: 'n' + i, release: false, exact: true, priority: 'normal' });
		}
		queue.add({ id: 'urgent-last', repo, commit: commits[6], item: 'u1', release: false, exact: true, priority: 'urgent' });
		gates.get(commits[0])();
		await w1;
		const w3 = workCheckQueue(queue, { run, note: async () => {}, signal: abort.signal, coalesceMs: 0 });
		await waitFor(() => started.includes('u1'));
		gates.get(commits[1])();
		await w2;
		gates.get(commits[6])();
		await w3;
		for (let i = 2; i <= 5; i += 1) {
			const w = workCheckQueue(queue, { run, note: async () => {}, signal: abort.signal, coalesceMs: 0 });
			await waitFor(() => started.includes(labels[i]));
			gates.get(commits[i])();
			await w;
		}
		console.log(JSON.stringify(started));
	} finally {
		abort.abort();
		for (const release of gates.values()) release();
		queue.close();
	}
`;

const releaseBlocksTwoNormalsScript = `
	import { CheckQueue } from ${JSON.stringify(resolve('scripts/shared-checks/checkQueue.ts'))};
	import { workCheckQueue } from ${JSON.stringify(resolve('scripts/shared-checks/checkWorker.ts'))};
	const [home, repo, c1, c2, c3] = process.argv.slice(1);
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
		queue.add({ id: 'rel-1', repo, commit: c1, item: 'r1', release: true, exact: true, priority: 'urgent' });
		const wr = workCheckQueue(queue, { run, note: async () => {}, signal: abort.signal, coalesceMs: 0 });
		await waitFor(() => started.includes(c1));
		queue.add({ id: 'norm-1', repo, commit: c2, item: 'n1', release: false, exact: true, priority: 'normal' });
		queue.add({ id: 'norm-2', repo, commit: c3, item: 'n2', release: false, exact: true, priority: 'normal' });
		const blocked = await workCheckQueue(queue, { run, note: async () => {}, signal: abort.signal, coalesceMs: 0 });
		const duringRelease = [...started];
		gates.get(c1)();
		await wr;
		const wn1 = workCheckQueue(queue, { run, note: async () => {}, signal: abort.signal, coalesceMs: 0 });
		await waitFor(() => started.includes(c2));
		const wn2 = workCheckQueue(queue, { run, note: async () => {}, signal: abort.signal, coalesceMs: 0 });
		await waitFor(() => started.includes(c3));
		const activeBoth = queue.activeSlots();
		gates.get(c2)();
		gates.get(c3)();
		await Promise.all([wn1, wn2]);
		console.log(JSON.stringify({ blocked, duringRelease, activeBoth, final: started }));
	} finally {
		abort.abort();
		for (const release of gates.values()) release();
		queue.close();
	}
`;

test('urgent request arriving behind 4 queued normals jumps ahead while normals stay FIFO', () => {
	const inputs = fixture();
	try {
		const out = execFileSync(
			'bun',
			['-e', urgentBehindFourNormalsScript, join(inputs.home, 'checks'), inputs.repo, inputs.first],
			{ encoding: 'utf8', timeout: 30_000 }
		);
		expect(JSON.parse(out)).toEqual(['a1', 'a2', 'u1', 'n1', 'n2', 'n3', 'n4']);
	} finally {
		rmSync(inputs.folder, { recursive: true, force: true });
	}
}, 40_000);

test('a running --release blocks 2 normals until completion, then both normals run concurrently', () => {
	const inputs = fixture();
	try {
		const out = execFileSync(
			'bun',
			[
				'-e',
				releaseBlocksTwoNormalsScript,
				join(inputs.home, 'checks'),
				inputs.repo,
				inputs.first,
				inputs.second,
				inputs.failing
			],
			{ encoding: 'utf8', timeout: 30_000 }
		);
		expect(JSON.parse(out)).toEqual({
			blocked: true,
			duringRelease: [inputs.first],
			activeBoth: 2,
			final: [inputs.first, inputs.second, inputs.failing]
		});
	} finally {
		rmSync(inputs.folder, { recursive: true, force: true });
	}
}, 40_000);

test('in-flight slot requests are isolated from legacy requests-table workers', () => {
	const inputs = fixture();
	const legacyCheckScript = `
		import { Database } from 'bun:sqlite';
		import { join } from 'node:path';
		import { CheckQueue } from ${JSON.stringify(resolve('scripts/shared-checks/checkQueue.ts'))};
		import { workCheckQueue } from ${JSON.stringify(resolve('scripts/shared-checks/checkWorker.ts'))};
		const [home, repo, commit] = process.argv.slice(1);
		const queue = new CheckQueue(home);
		const abort = new AbortController();
		let releaseRun;
		const run = () => new Promise((resolveRun) => {
			releaseRun = () => resolveRun({ status: 'passed', checks: [], elapsedMs: 1, tree: commit });
		});
		try {
			queue.add({ id: 'slot-req-1', repo, commit, item: 'g4bb8d', release: false, exact: true, priority: 'normal' });
			const worker = workCheckQueue(queue, { run, note: async () => {}, signal: abort.signal, coalesceMs: 0 });
			const deadline = Date.now() + 5000;
			while (!releaseRun && Date.now() < deadline) await Bun.sleep(20);
			const legacyDb = new Database(join(home, 'queue.sqlite'));
			legacyDb.exec('CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY, priority INTEGER NOT NULL, request TEXT NOT NULL, result TEXT, notified INTEGER NOT NULL DEFAULT 0)');
			const visibleToLegacy = legacyDb.query('SELECT id FROM requests WHERE result IS NULL').all();
			legacyDb.close();
			releaseRun();
			await worker;
			console.log(JSON.stringify(visibleToLegacy));
		} finally {
			abort.abort();
			releaseRun?.();
			queue.close();
		}
	`;
	try {
		const out = execFileSync(
			'bun',
			['-e', legacyCheckScript, join(inputs.home, 'checks'), inputs.repo, inputs.first],
			{ encoding: 'utf8', timeout: 30_000 }
		);
		expect(JSON.parse(out)).toEqual([]);
	} finally {
		rmSync(inputs.folder, { recursive: true, force: true });
	}
}, 40_000);
