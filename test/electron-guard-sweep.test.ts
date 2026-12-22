import { describe, expect, test } from 'vitest';
import {
	isTestElectron,
	limits,
	type Lease,
	type Proc
} from '../output/built-factories/TestFactory/steps/prepare-env/electron-guard/policy';
import {
	largestGroups,
	lowMemoryDue,
	sweepElectron
} from '../output/built-factories/TestFactory/steps/prepare-env/electron-guard/sweep';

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
describe('which processes the safety net matches', () => {
	test('matches only Electron run from node_modules', () => {
		expect(installed.filter(isTestElectron)).toEqual([]);
		expect(
			[
				mac,
				`${mac} --user-data-dir=/tmp/x .`,
				'/p/node_modules/electron/dist/electron /a.js'
			].every(isTestElectron)
		).toBe(true);
	});
});

describe('what the safety net stops', () => {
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
