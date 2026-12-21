import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import {
	alive,
	footprints,
	freePercent,
	processes
} from '../output/built-factories/TestFactory/steps/guard-electron/host';
import {
	isTestElectron,
	limits,
	type Lease,
	type Proc
} from '../output/built-factories/TestFactory/steps/guard-electron/policy';
import {
	largestGroups,
	lowMemoryDue,
	sweepElectron
} from '../output/built-factories/TestFactory/steps/guard-electron/sweep';

const guard = join(
	__dirname,
	'../output/built-factories/TestFactory/steps/guard-electron/guard-electron.ts'
);
const groupModule = join(
	__dirname,
	'../output/built-factories/TestFactory/steps/guard-electron/group.ts'
);
/** The launch tests start real (fake-Electron) processes and need the memory the guard asks for. */
const roomy = freePercent() >= limits.launchFreePercent;
let root: string;
let fake: string;
const started: ChildProcess[] = [];

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'electron-guard-'));
	mkdirSync(join(root, 'node_modules/electron/dist'), { recursive: true });
	fake = join(root, 'node_modules/electron/dist/electron');
	symlinkSync(process.execPath, fake);
	writeFileSync(
		join(root, 'app.js'),
		`const fs=require('node:fs');const [mode]=process.argv.slice(2);
fs.writeFileSync(${JSON.stringify(join(root, 'pid'))},String(process.pid));console.error('Debugger listening on ws://fake');
if(mode==='pass')process.exit(0);if(mode==='fail')process.exit(3);
if(mode==='grow')globalThis.hold=Array.from({length:40},()=>Buffer.alloc(8<<20,1));
setInterval(()=>{},1000);`
	);
});
afterEach(() => {
	for (const child of started.splice(0)) child.kill('SIGKILL');
	if (existsSync(join(root, 'pid'))) {
		const pid = Number(readFileSync(join(root, 'pid'), 'utf8'));
		if (alive(pid)) process.kill(pid, 'SIGKILL');
	}
	rmSync(root, { recursive: true, force: true });
});

function launch(mode: string, env: Record<string, string> = {}) {
	const child = spawn('bun', [guard, join(root, 'app.js'), mode], {
		env: {
			...process.env,
			HARNESS_ELECTRON_BIN: fake,
			HARNESS_ELECTRON_STATE_DIR: join(root, 'state'),
			HARNESS_ELECTRON_WAIT_MS: '0',
			...env
		}
	});
	started.push(child);
	let output = '';
	child.stderr!.on('data', (data) => (output += data));
	const done = new Promise<number | null>((resolve) => child.on('close', resolve));
	const up = async () => {
		await expect.poll(() => output, { timeout: 15_000 }).toContain('Debugger listening');
		return Number(readFileSync(join(root, 'pid'), 'utf8'));
	};
	return { child, done, up, output: () => output };
}
const gone = (pid: number) => expect.poll(() => alive(pid), { timeout: 10_000 }).toBe(false);
const held = () => existsSync(join(root, 'state/lock'));

describe.runIf(roomy)('guarded Electron launch', () => {
	test.each([
		['pass', 0],
		['fail', 3]
	])('closes after %s and frees the lock', async (mode, code) => {
		const run = launch(mode as string);
		expect(await run.done).toBe(code);
		await gone(Number(readFileSync(join(root, 'pid'), 'utf8')));
		expect(held()).toBe(false);
	});
	test.each(['SIGINT', 'SIGTERM', 'SIGKILL'] as const)(
		'closes when the launcher gets %s',
		async (name) => {
			const run = launch('wait');
			const pid = await run.up();
			run.child.kill(name);
			await run.done;
			await gone(pid);
		}
	);
	test('allows one per computer', async () => {
		const first = launch('wait');
		await first.up();
		const second = launch('pass');
		expect(await second.done).toBe(1);
		expect(second.output()).toContain('Only one runs per computer');
		expect(first.child.exitCode).toBeNull();
		first.child.kill('SIGTERM');
		await first.done;
	});
	test('stops above its memory limit with a clear error', async () => {
		const run = launch('grow', { HARNESS_ELECTRON_LIMIT_MIB: '150' });
		expect(await run.done).not.toBe(0);
		expect(run.output()).toContain('over the 150 MiB limit');
		await gone(Number(readFileSync(join(root, 'pid'), 'utf8')));
	}, 30_000);
	test('refuses to start under the free memory floor', async () => {
		const run = launch('pass', { HARNESS_ELECTRON_FREE_FLOOR: '101' });
		expect(await run.done).toBe(1);
		expect(run.output()).toContain('memory is free');
		expect(existsSync(join(root, 'pid'))).toBe(false);
	});
	test.runIf(process.platform === 'darwin')(
		'runs in its own memory group, not its launcher’s',
		async () => {
			const run = launch('wait');
			const pid = await run.up();
			const script = `const g=await (await import(${JSON.stringify(groupModule)})).groupReader();console.log(JSON.stringify(process.argv.slice(1).map(Number).map(g)))`;
			const ids = [pid, process.pid, run.child.pid!].map(String);
			const [own, shell, launcher] = JSON.parse(
				execFileSync('bun', ['-e', script, '--', ...ids], { encoding: 'utf8' })
			);
			expect(own).toMatch(/^\d+$/);
			expect([shell, launcher]).not.toContain(own);
			expect(launcher).toBe(shell);
			run.child.kill('SIGTERM');
			await run.done;
		}
	);
});

const proc = (pid: number, command: string, ppid = 1): Proc => ({ pid, ppid, ageMs: 0, command });
const installed = [
	'/Applications/Harness.app/Contents/MacOS/Harness',
	'/Applications/Grok Bot.app/Contents/MacOS/Grok Bot',
	'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
	'/Applications/Xcode.app/Contents/MacOS/Xcode',
	'/Applications/X.app/Contents/Resources/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron',
	'vim /p/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron',
	'/bin/zsh -c /p/node_modules/electron/dist/electron'
];
const mac = '/u/My Projects/p/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron';

describe('safety net', () => {
	test('matches only Electron run from node_modules', () => {
		expect(installed.filter(isTestElectron)).toEqual([]);
		expect(
			[
				mac,
				`${mac} --user-data-dir=/tmp/x .`,
				`${fake ?? '/p/node_modules/electron/dist/electron'} /a.js`
			].every(isTestElectron)
		).toBe(true);
	});
	const sweep = (input: {
		processes: Proc[];
		mib?: number;
		lease?: Lease | null;
		now?: number;
		dead?: number[];
		seen?: Map<number, number>;
	}) =>
		sweepElectron({
			processes: input.processes,
			footprints: new Map(input.processes.map((p) => [p.pid, input.mib ?? 100])),
			lease: input.lease ?? null,
			alive: (pid) => !input.dead?.includes(pid),
			memory: { unmanagedSince: input.seen ?? new Map() },
			now: input.now ?? 0
		});
	test('leaves installed apps alone however large or old', () => {
		const apps = installed.map((command, i) => proc(10 + i, command));
		expect(sweep({ processes: apps, mib: 30_000, seen: new Map(), now: 1e12 })).toEqual([]);
	});
	test('stops an orphan after two minutes and a huge one at once, with its tree', () => {
		const list = [
			proc(5, mac),
			proc(6, '/x/helper', 5),
			...installed.map((c, i) => proc(10 + i, c))
		];
		const seen = new Map<number, number>();
		expect(sweep({ processes: list, seen })).toEqual([]);
		expect(sweep({ processes: list, seen, now: limits.orphanMs })).toMatchObject([
			{ pid: 5, pids: [5, 6] }
		]);
		expect(sweep({ processes: list, mib: 3000 })[0].reason).toContain('over 4096');
	});
	test('closes an owner-less preview after two hours, never an owned or test one', () => {
		const list = [proc(2, 'bun supervise'), proc(5, mac, 2)];
		const lease: Lease = {
			kind: 'preview',
			item: 'abc123',
			owner: { pid: 9, name: 'codex' },
			relayPid: 3,
			supervisorPid: 2,
			electronPid: 5,
			startedAt: 0
		};
		const now = limits.previewMs + 1;
		expect(sweep({ processes: list, lease, now })).toEqual([]);
		expect(sweep({ processes: list, lease: { ...lease, kind: 'test' }, now, dead: [9] })).toEqual(
			[]
		);
		expect(sweep({ processes: list, lease, now, dead: [9] })).toMatchObject([
			{ pid: 5, item: 'abc123' }
		]);
	});
	test('reads real footprints and picks out only the fake among real processes', async () => {
		const child = spawn(fake, [join(root, 'app.js'), 'wait']);
		started.push(child);
		await expect.poll(() => existsSync(join(root, 'pid'))).toBe(true);
		const list = processes();
		expect(footprints().get(child.pid!)).toBeGreaterThan(1);
		const stops = sweepElectron({
			processes: list.filter((p) => p.pid === child.pid || !isTestElectron(p.command)),
			footprints: new Map(),
			lease: null,
			alive,
			memory: { unmanagedSince: new Map([[child.pid!, -limits.orphanMs]]) },
			now: 0
		});
		expect(stops.map((stop) => stop.pid)).toEqual([child.pid]);
	});
	test('alerts after two low minutes, then hourly, naming the tmux group', () => {
		const state = { since: null, alertedAt: null };
		const at = (now: number, low = true) => lowMemoryDue(state, low, now);
		expect([
			at(0),
			at(119_000),
			at(120_000),
			at(150_000),
			at(120_000 + limits.alertEveryMs),
			at(1, false),
			at(2)
		]).toEqual([false, false, true, false, true, false, false]);
		const list = [proc(1, 'tmux -u new'), proc(2, 'node vitest'), proc(3, '/Applications/X.app/x')];
		const groups = largestGroups(
			list,
			new Map([
				[1, 1],
				[2, 900],
				[3, 500]
			]),
			(pid) => (pid === 3 ? 'b' : 'a')
		);
		expect(groups[0]).toMatchObject({ name: 'tmux (all sessions)', mib: 901, count: 2 });
	});
});

test('every test and preview launch goes through the guard', () => {
	const repo = join(__dirname, '..');
	const files = execFileSync('git', ['grep', '-lE', '_electron\\.launch\\(', '--', 'packages'], {
		cwd: repo,
		encoding: 'utf8'
	});
	const calls = files
		.trim()
		.split('\n')
		.flatMap((file) => readFileSync(join(repo, file), 'utf8').split('_electron.launch(').slice(1));
	expect(calls.length).toBeGreaterThanOrEqual(6);
	expect(calls.filter((call) => !/^\s*guardedElectron\(/.test(call))).toEqual([]);
});
