import { execFileSync } from 'node:child_process';
import { fixture } from './shared-checks.fixture';
import { rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { withTempDir } from './support/temporary';

const module = (name: string) => JSON.stringify(resolve(`scripts/shared-checks/${name}.ts`));
const script = `
	import { CheckQueue } from ${module('checkQueue')};
	import { checkGit } from ${module('checkGit')};
	import { workCheckQueue } from ${module('checkWorker')};
	import { trackCheckStep } from ${module('checkStall')};
	const [repo, home, head] = process.argv.slice(1);
	const queue = new CheckQueue(home);
	const request = (id) => ({ id, repo, item: 'fixture123', commit: head, base: head, priority: 'normal', release: false });
	const deps = (run) => ({ run, note: async () => {}, signal: new AbortController().signal, stallLimitMs: 300 });
	const waitForAbort = (_tree, _release, signal) => new Promise((_, reject) =>
		signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
	const longStep = () => trackCheckStep(() => Bun.sleep(900)).then(() => ({ status: 'passed', checks: [], elapsedMs: 900 }));
	queue.add(request('stalled'));
	await workCheckQueue(queue, deps(waitForAbort));
	queue.add(request('working'));
	await workCheckQueue(queue, deps(longStep));
	let runs = 0, active = 0, peak = 0;
	for (let i = 0; i < 24; i++) {
		const blob = checkGit(repo, ['hash-object', '-w', '--stdin'], String(i));
		const tree = checkGit(repo, ['mktree'], '100644 blob ' + blob + '\\tfile-' + i + '\\n');
		const tip = checkGit(repo, ['-c', 'user.name=T', '-c', 'user.email=t@e.invalid', 'commit-tree',
			tree, '-p', head, '-m', String(i)]);
		queue.add({ ...request('backlog-' + i), commit: tip });
	}
	await workCheckQueue(queue, deps(async () => ({ status: 'failed', checks: [], elapsedMs: ++runs })));
	const remaining = queue.pending().length;
	const first = queue.result('backlog-0')?.status;
	await workCheckQueue(queue, {...deps(async () => {
		peak=Math.max(peak,++active);
		await trackCheckStep(()=>Bun.sleep(200));
		active--;
		return {status:'passed',checks:[],elapsedMs:200};
	}),candidateSlots:async()=>2});
	const pairs=[2,3,4,5].map(i=>queue.result('backlog-'+i)?.batch);
	const relatched = await queue.work(async () => {});
	console.log(JSON.stringify({ peak, pairs, runs, remaining, first, stalled: queue.result('stalled'), working: queue.result('working')?.status, relatched }));
	queue.close();
`;

test('a worker with no running step for the stall limit releases the queue with a blocked result', async () => {
	await withTempDir('shared-check-stall-', (folder) => {
		const repo = join(folder, 'repo');
		execFileSync('git', ['init', '-q', repo]);
		writeFileSync(join(repo, 'a.txt'), 'a');
		execFileSync('git', ['-C', repo, 'add', '.']);
		execFileSync('git', [
			'-C',
			repo,
			'-c',
			'user.name=T',
			'-c',
			'user.email=t@e.invalid',
			'commit',
			'-qm',
			'a'
		]);
		const head = execFileSync('git', ['-C', repo, 'rev-parse', 'HEAD'], {
			encoding: 'utf8'
		}).trim();
		const out = execFileSync('bun', ['-e', script, repo, join(folder, 'home'), head], {
			encoding: 'utf8',
			timeout: 30_000
		});
		const result = JSON.parse(out.trim().split('\n').pop()!);
		expect(result.stalled).toMatchObject({ status: 'blocked', batch: [head] });
		expect(result.stalled.detail).toContain('made no progress for 30 minutes');
		expect(result.working).toBe('passed');
		expect(result.relatched).toBe(true);
		expect(result.first).toBe('failed');
		expect(result.remaining, 'bound failed bisection before publishing results').toBe(22);
		expect(result.runs).toBe(3);
		expect(result.peak).toBe(2);
		expect(result.pairs[0]).toHaveLength(2);
		expect(result.pairs[0]).toEqual(result.pairs[1]);
		expect(result.pairs[2]).toEqual(result.pairs[3]);
		expect(new Set(result.pairs.flat()).size).toBe(4);
	});
}, 35_000);

test('MOCK rejects a peer result when its lease changes before the first renewal', async () => {
	await withTempDir('shared-check-owner-', (repo) => {
		const remote = join(repo, 'remote.git');
		execFileSync('git', ['init', '-q', repo]);
		execFileSync('git', ['init', '--bare', '-q', remote]);
		const proof = `
			import { withSharedCheckLease } from ${module('checkLease')};
			import { checkGit, emptyCheckCommit } from ${module('checkGit')};
			const [repo, remote] = process.argv.slice(1);
			const tree = 'a'.repeat(40);
			const ref = 'refs/harness/check-inflight/v1/' + tree;
			const other = emptyCheckCommit(repo, 'other owner', true);
			const run = (fn) => withSharedCheckLease({ repo, tree }, remote, new AbortController().signal, fn, true);
			const initial = await run(async () => 'accepted');
			const replaced = await run(async () => {
				checkGit(repo, ['push', '--force', remote, other + ':' + ref]);
				return 'accepted';
			}).catch(() => 'lost');
			console.log(JSON.stringify({ initial, replaced, retained: checkGit(remote, ['rev-parse', ref]) === other }));
		`;
		const result = execFileSync('bun', ['-e', proof, repo, remote], {
			encoding: 'utf8',
			timeout: 15_000
		});
		expect(JSON.parse(result)).toEqual({ initial: 'accepted', replaced: 'lost', retained: true });
	});
});

const peerProof = `
	import { mock } from 'bun:test';
	import { CheckQueue } from './scripts/shared-checks/checkQueue';
	const [repo, home, first, second, mode] = process.argv.slice(1);
	const queue = new CheckQueue(home);
	const calls = [], receipts = [];
	const peerStarted = Promise.withResolvers();
	const request = (id, commit) => ({ repo, commit, id, priority: 'normal', exact: true, release: false });
	const test = (id) => ({ id, cwd: '.', browser: false, timeoutMs: 600000,
		command: ['/bin/sh', '-c', 'bun x vitest run ' + id] });
	const plan = { mode: 'focused', importsChecked: true,
		checks: [test('test/resource-scripts.test.ts'), test('test/tracker-ember-routing.test.ts')] };
	if (mode === 'browser') plan.checks[1].browser = true;
	if (mode === 'unknown') plan.mode = 'unknown';
	if (mode === 'full') plan.mode = 'release';
	if (mode === 'mac') plan.checks[1] = test('test/mac.test.ts');
	if (mode === 'shell') plan.checks[1].command[2] += ' && echo bad';
	if (mode === 'setup') plan.setup = [test('test/unsafe.test.ts')];
	if (mode === 'heavy') plan.checks[1].command = ['bun', 'run', 'test:all'];
	const cache = await import('./scripts/shared-checks/checkCache');
	mock.module('./scripts/shared-checks/checkPlanning', () => ({
		checkPlan: async () => plan, installCheckDependencies: {id:'mock-install'}, installCheckChromium: {id:'mock-browser'}
	}));
	mock.module('./scripts/shared-checks/checkCache', () => ({ ...cache, trustedCheckRemote: () => true }));
	mock.module('./scripts/shared-checks/checkLease', () => ({
		withSharedCheckLease: async (_, remote, signal, run) => {
			if (remote !== 'origin') throw Error('missing authority');
			const output = await run(signal);
			if (mode === 'lost') throw Error('lost lease');
			return output;
		}
	}));
	const { nucReceipt } = await import('./scripts/shared-checks/checkScheduling');
	mock.module('./scripts/shared-checks/checkPrimaryDispatch', () => ({
		nucEnabled: () => mode !== 'off',
		currentCheckPlacement: () => mode === 'missing' ? undefined : {ranked:[{node:'dcnuc3',status:'ok',fits:true,reasons:[]}]},
		runNuc: async (home, candidate, nonce, signal) => {
			calls.push([candidate.commit, await queue.work(async () => {}), !!queue.result('primary')]);
			peerStarted.resolve();
			if (mode === 'disconnect') throw Error('lost connection');
			if (mode === 'cancel') queue.cancel(repo, 'peer');
			if (mode === 'stale') candidate = { ...candidate, base: first };
			if (mode === 'tree') candidate = { ...candidate, tree: first };
			if (mode === 'replay') nonce = 'old';
			const receiptPlan = mode === 'partial' ? { ...plan, checks: plan.checks.slice(1) } : plan;
			return nucReceipt(candidate, receiptPlan, nonce);
		}
	}));
	const { workCheckQueue } = await import('./scripts/shared-checks/checkWorker');
	queue.add(request('primary', first));
	queue.add(request('peer', second));
	queue.add(request('duplicate', second));
	await workCheckQueue(queue, {
		signal: new AbortController().signal, note: async () => {},
		recordReceipt: async (request) => receipts.push(request.id),
		run: async () => {
			// Keep the primary busy until the peer actually starts. Serial dispatch still fails.
			if (mode === 'valid') await Promise.race([peerStarted.promise, Bun.sleep(3000)]);
			else await Bun.sleep(100);
			return { status: 'passed', checks: [], elapsedMs: 100 };
		}
	});
	console.log(JSON.stringify({ calls, receipts, result: queue.result('peer'), pending: queue.pending().map(r => r.id) }));
	queue.close();
`;

function runPeer(mode: string) {
	const inputs = fixture();
	const { folder, repo, home, first, second } = inputs;
	try {
		const output = execFileSync('bun', ['-e', peerProof, repo, home, first, second, mode], {
			encoding: 'utf8',
			timeout: 10_000
		});
		return { ...JSON.parse(output), second };
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

test('MOCK one Linux worker overlaps the primary under one latch and reports exact checks', () => {
	const proof = runPeer('valid');
	expect(proof.calls, 'one NUC claim while the primary is busy').toEqual([
		[proof.second, false, false]
	]);
	expect(proof.receipts).toEqual(['peer', 'duplicate']);
	expect(proof.result.testedCommit).toBe(proof.second);
	expect(proof.result.checks.map(({ id }: { id: string }) => id)).toEqual([
		'test/resource-scripts.test.ts',
		'test/tracker-ember-routing.test.ts'
	]);
	expect(proof.pending).toEqual([]);
});

test.each(['off', 'missing', 'unknown', 'full', 'browser', 'heavy', 'mac', 'shell', 'setup'])(
	'MOCK keeps %s on the authority',
	(mode) => {
		const proof = runPeer(mode);
		expect(proof.calls).toEqual([]);
		expect(proof.pending).toEqual(['peer', 'duplicate']);
	}
);

test.each(['lost', 'stale', 'tree', 'partial', 'replay', 'disconnect', 'cancel'])(
	'MOCK rejects %s without a Linux receipt',
	(mode) => {
		const proof = runPeer(mode);
		expect(proof.calls).toHaveLength(1);
		expect(proof.receipts).toEqual([]);
		expect(proof.pending).toEqual(mode === 'cancel' ? ['duplicate'] : ['peer', 'duplicate']);
	}
);
