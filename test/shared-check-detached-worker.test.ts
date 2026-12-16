import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import type { Fixture } from './shared-checks.test.types';
import { isolatedTransport } from './shared-check-result.fixture';
import { fixture, git, holdCheckWorker, submit } from './shared-checks.fixture';
import { createTempDirectory } from './support/temporary';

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
		const home = await createTempDirectory('check cargo ');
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

test.each(['split', 'split-omit', 'split-fail'])(
	'MOCK mixed exact plan %s',
	async (mode) => {
		const home = await createTempDirectory('shared-check-split-');
		try {
			const proof = isolatedTransport(home, mode);
			expect(proof.attempted).toBe(false);
			expect(proof.offered, 'reviewed subset offered').toBe(true);
			expect(proof.refs).toBe('');
			if (mode === 'split-omit') {
				expect(proof.local).toEqual([]);
				expect(proof.pending).toEqual(['peer']);
				return;
			}
			if (mode === 'split-fail') {
				expect(proof.local).toEqual(['static:types:.']);
				expect(proof.status).not.toBe('passed');
				expect(proof.pending).toEqual(['peer']);
				return;
			}
			expect(proof.local).toEqual(['static:types:.', 'test/other.test.ts']);
			expect(proof.status).toBe('passed');
			expect(proof.result.checks).toEqual([
				expect.objectContaining({ id: 'static:types:.', log: 'MOCK', key: expect.any(String) }),
				expect.objectContaining({ id: 'test/resource-scripts.test.ts', key: expect.any(String) }),
				expect.objectContaining({ id: 'test/other.test.ts', log: 'MOCK', key: expect.any(String) })
			]);
			expect(proof.result.detail).toContain('dcnuc3');
			expect(proof.result.detail).toContain('test/resource-scripts.test.ts');
		} finally {
			rmSync(home, { recursive: true, force: true });
		}
	},
	15000
);

test('MOCK routes a lone non-exact request through the candidate lease', async () => {
	const home = await createTempDirectory('single-nuc-');
	try {
		const proof = isolatedTransport(home, 'single');
		expect(proof.status, JSON.stringify(proof.result)).toBe('passed');
		expect(proof.offered).toBe(true);
		expect(proof.refs).toBe('');
		expect(proof.local).toContain('packages/desktop/tests/e2e/project-overview-electron.spec.ts');
		expect(proof.local).not.toContain('test/resource-scripts.test.ts');
		expect(proof.result.checks).toHaveLength(2);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
}, 15000);
