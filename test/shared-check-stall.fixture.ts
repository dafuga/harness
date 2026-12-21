import { resolve } from 'node:path';

export const checkModule = (name: string) =>
	JSON.stringify(resolve(`scripts/shared-checks/${name}.ts`));

export const stallScript = `
	import { CheckQueue } from ${checkModule('checkQueue')};
	import { checkGit } from ${checkModule('checkGit')};
	import { workCheckQueue } from ${checkModule('checkWorker')};
	import { trackCheckStep } from ${checkModule('checkStall')};
	const [repo, home, head] = process.argv.slice(1);
	const queue = new CheckQueue(home);
	const request = (id) => ({ id, repo, item: 'fixture123', commit: head, base: head, priority: 'normal', release: false });
	const deps = (run, stallLimitMs = 300) => ({ run, note: async () => {}, signal: new AbortController().signal, stallLimitMs });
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
	await workCheckQueue(queue, deps(async () => ({ status: 'failed', checks: [], elapsedMs: ++runs }), 5_000));
	const remaining = queue.pending().length;
	const first = queue.result('backlog-0')?.status;
	await workCheckQueue(queue, {...deps(async () => {
		peak=Math.max(peak,++active);
		await trackCheckStep(()=>Bun.sleep(200));
		active--;
		return {status:'passed',checks:[],elapsedMs:200};
	}, 5_000),candidateSlots:async()=>2});
	const pairs=[2,3,4,5].map(i=>queue.result('backlog-'+i)?.batch);
	const relatched = await queue.work(async () => {});
	console.log(JSON.stringify({ peak, pairs, runs, remaining, first, stalled: queue.result('stalled'), working: queue.result('working')?.status, relatched }));
	queue.close();
`;

export const peerProof = `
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
