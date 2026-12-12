import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import type { Fixture } from './shared-checks.test.types';
import { fixture, git, holdCheckWorker, submit } from './shared-checks.fixture';

test('stopping every waiting client mid-batch leaves the batch running to its results', async () => {
	const inputs = fixture({ pauseCombined: true });
	const release = holdCheckWorker(inputs);
	const submissions = Promise.allSettled([
		submit(inputs, inputs.first, 'first1'),
		submit(inputs, inputs.second, 'second2')
	]);
	try {
		let ids: string[] = [];
		try {
			await expect
				.poll(
					() => (ids = [inputs.first, inputs.second].map((commit) => requestId(inputs, commit))),
					{ timeout: 10_000 }
				)
				.not.toContain('');
		} finally {
			release();
		}
		await expect.poll(() => existsSync(inputs.started), { timeout: 30_000 }).toBe(true);
		const testPid = Number(readFileSync(inputs.started, 'utf8'));
		const clients = processes(inputs).filter((row) => !row.command.includes('--drain'));
		expect(clients.length).toBeGreaterThanOrEqual(2);
		for (const { pid } of clients) process.kill(pid, 'SIGTERM');
		await submissions;
		expect(isRunning(testPid)).toBe(true);
		await expect
			.poll(() => statuses(inputs, ids), { timeout: 45_000 })
			.toEqual([expect.any(String), expect.any(String)]);
	} finally {
		await submissions;
		await expect.poll(() => processes(inputs).length, { timeout: 15_000 }).toBe(0);
		rmSync(inputs.folder, { recursive: true, force: true });
	}
}, 120_000);

function processes({ folder }: Fixture) {
	return execFileSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8' })
		.split('\n')
		.map((line) => line.trim().match(/^(\d+) (.*)$/))
		.filter((match): match is RegExpMatchArray => Boolean(match))
		.map(([, pid, command]) => ({ pid: Number(pid), command }))
		.filter(({ command }) => command.includes(join(folder, 'check-client.ts')));
}

function statuses({ home }: Fixture, ids: string[]): (string | null)[] {
	const db = new DatabaseSync(join(home, 'checks', 'queue.sqlite'), { readOnly: true });
	try {
		const row = db.prepare(
			"SELECT json_extract(result, '$.status') AS status FROM requests WHERE id = ?"
		);
		return ids.map((id) => (row.get(id) as { status: string | null } | undefined)?.status ?? null);
	} finally {
		db.close();
	}
}

function requestId({ repo }: Fixture, commit: string): string {
	const rows = git(
		repo,
		'for-each-ref',
		'--format=%(objectname) %(refname:strip=3)',
		'refs/harness/queued-checks'
	);
	const row = rows.split('\n').find((line) => line.startsWith(`${commit} `));
	return row?.split(' ')[1] ?? '';
}

function isRunning(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

const peerProof = `
	import { mock } from 'bun:test';
	import { CheckQueue } from './scripts/shared-checks/checkQueue';
	const [repo, home, first, second, mode] = process.argv.slice(1);
	const queue = new CheckQueue(home);
	const calls = [];
	const receipts = [];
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
	mock.module('./scripts/shared-checks/checkPlanning', () => ({ checkPlan: async () => plan }));
	mock.module('./scripts/shared-checks/checkCache', () => ({ trustedCheckRemote: () => true }));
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
		runNuc: async (home, candidate, nonce, signal) => {
			calls.push([candidate.commit, await queue.work(async () => {}), !!queue.result('primary')]);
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
			await Bun.sleep(100);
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

test.each(['off', 'unknown', 'full', 'browser', 'heavy', 'mac', 'shell', 'setup'])(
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

function toolProbe(home: string) {
	const file = join(home, 'worker.ts');
	const drainer = resolve('scripts/shared-checks/checkDrainer.ts');
	const scheduling = resolve('scripts/shared-checks/checkScheduling.ts');
	const kernel = resolve('scripts/build-kernel/pinnedToolchain.ts');
	writeFileSync(
		file,
		`
  import {execFileSync} from 'node:child_process';
  import {startCheckDrainer} from ${JSON.stringify(drainer)};
  import {checkEnvironment} from ${JSON.stringify(scheduling)};
  import {pinnedToolchain} from ${JSON.stringify(kernel)};
  const home=process.env.HOME;
  if(process.argv[2]!=='--drain'){
   if(!startCheckDrainer({home,pending:()=>[{}]},process.argv[1]))throw Error('Missing drainer');
  }else{
   const env=checkEnvironment(process.env);
   let tool='rustup unavailable';
   try{tool=pinnedToolchain('cargo',{cwd:home,env}).command;}catch{}
   const cargo=execFileSync('cargo',['--version'],{env,encoding:'utf8'}).trim();
   await Bun.write(home+'/result',JSON.stringify({
    cargo,tool,path:env.PATH,leaked:!!env.SYNTHETIC_SECRET,
    toolchain:env.RUSTUP_TOOLCHAIN,rustupHome:env.RUSTUP_HOME,cargoHome:env.CARGO_HOME
   }));
  }
 `
	);
	writeFileSync(join(home, 'rust-toolchain.toml'), '[toolchain]\nchannel="1.99.0"\n');
	return file;
}

test.each(['home', 'custom', 'already-present', 'precedence', 'relative'])(
	'detached checks find pinned rustup with %s Cargo lookup',
	async (mode) => {
		const home = mkdtempSync(join(tmpdir(), 'check cargo '));
		try {
			const custom = mode === 'custom' || mode === 'precedence';
			const cargo = join(home, custom ? 'cargo root' : '.cargo');
			const fallback = mode === 'relative' ? 'relative' : undefined;
			const cargoHome = custom ? cargo : fallback;
			const bin = join(cargo, 'bin'),
				first = join(home, 'first');
			const initial =
				mode === 'already-present' || mode === 'precedence' ? [first, bin, bin] : [first];
			const script =
				'#!/bin/sh\n[ "$*" = "which --toolchain 1.99.0 cargo" ] || exit 1\necho "${0%/*}/cargo"\n';
			for (const path of [bin, first]) {
				mkdirSync(path, { recursive: true });
				writeFileSync(join(path, 'rustup'), script, { mode: 0o700 });
				const version = path === bin ? '1.99.0' : '1.72.0';
				writeFileSync(join(path, 'cargo'), `#!/bin/sh\necho cargo ${version}\n`, { mode: 0o700 });
			}
			const bun = execFileSync('which', ['bun'], { encoding: 'utf8' }).trim();
			execFileSync(bun, [toolProbe(home)], {
				cwd: home,
				env: {
					HOME: home,
					PATH: initial.join(delimiter),
					CARGO_HOME: cargoHome,
					RUSTUP_TOOLCHAIN: 'deliberate',
					RUSTUP_HOME: join(home, 'rustup root'),
					SYNTHETIC_SECRET: 'unrelated'
				}
			});
			const result = join(home, 'result');
			await expect.poll(() => existsSync(result), { timeout: 10000 }).toBe(true);
			const proof = JSON.parse(readFileSync(result, 'utf8'));
			expect(proof.cargo).toBe('cargo 1.99.0');
			expect(proof.tool).toBe(join(bin, 'cargo'));
			expect(proof.toolchain).toBe('deliberate');
			expect(proof.rustupHome).toBe(join(home, 'rustup root'));
			expect(proof.cargoHome).toBe(cargoHome);
			expect(proof.path.split(delimiter)).toEqual([bin, first]);
			expect(proof.leaked).toBe(false);
		} finally {
			rmSync(home, { recursive: true, force: true });
		}
	},
	15000
);
