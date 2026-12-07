import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { expect } from 'vitest';
import { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { trackerHostWatchdog } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdog';
import { trackerNodeRuntime } from '../../src/services/projects-sessions/tracker-node-service/trackerNodeRuntime';
import { cleanupPids, pidAlive } from './trackerCloseProcessFixture';
import { onIdleHost } from './trackerHostResourceFixture';
import { managedFixtureBindings, managedForegroundConfig } from './trackerManagedProcessFixture';
import type { TrackerSlotFixture } from './trackerSlotFixture.types';

const geminiComposer =
	'────────────────────────────────────────────────────────────\n> \n────────────────────────────────────────────────────────────\n? for shortcuts                                    Gemini 4 Hydrogen · low';

function managedGeminiTmuxScript(statePath: string) {
	return `
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const args = process.argv.slice(2);
const panes = fs.existsSync(${JSON.stringify(statePath)}) ? JSON.parse(fs.readFileSync(${JSON.stringify(statePath)}, 'utf8')) : {};
const save = (s) => fs.writeFileSync(${JSON.stringify(statePath)}, JSON.stringify(s));
const cmdIdx = args.indexOf('-L') >= 0 ? args.indexOf('-L') + 2 : 0;
const socket = args.indexOf('-L') >= 0 ? args[args.indexOf('-L') + 1] : 'default';
const cmd = args[cmdIdx], rest = args.slice(cmdIdx + 1);
const line = (n, p) => [n, p.created, 71, p.id, p.pid, Math.floor(p.activity), 2, 1, 0, 0, 0, 0, 1, 1, 'sh'].join('|');
const targetArg = rest.includes('-t') ? rest[rest.indexOf('-t') + 1] : '';
const find = () => { const c = targetArg.replace(/^=/, '').replace(/:$/, ''); return panes[c] ? [c, panes[c]] : Object.entries(panes).find(([, p]) => p.id === c); };
if (cmd === 'list-windows') process.exit(0);
else if (cmd === 'list-panes') {
	if (socket !== 'default') { process.stderr.write('no server running on ' + socket); process.exit(1); }
	const fmt = rest[rest.indexOf('-F') + 1] ?? '';
	if (!targetArg) process.stdout.write(Object.entries(panes).map(([n, p]) => line(n, p)).join('\\n') + (Object.keys(panes).length ? '\\n' : ''));
	else { const f = find(); if (!f) { process.stderr.write('can\\'t find session: ' + targetArg); process.exit(1); } process.stdout.write((fmt === '#{pane_id}' ? f[1].id : fmt.includes('pane_pid') ? f[1].id + '|' + f[1].pid : line(f[0], f[1])) + '\\n'); }
} else if (cmd === 'capture-pane') { const f = find(); process.stdout.write(f ? f[1].screen : ''); }
else if (cmd === 'display-message') { const f = find(); if (!f) process.exit(1); process.stdout.write((rest.at(-1) === '#{pane_current_path}' ? f[1].cwd : line(f[0], f[1])) + '\\n'); }
else if (cmd === 'show-environment') { const f = find(); if (!f) { process.stderr.write('no such session: =' + targetArg.replace(/^=/, '')); process.exit(1); } process.stdout.write('HARNESS_TRACKER_ATTEMPT=' + f[1].token + '\\n'); }
else if (cmd === 'new-session') {
	const n = rest[rest.indexOf('-s') + 1], cwd = rest[rest.indexOf('-c') + 1], tok = rest[rest.indexOf('-e') + 1].split('=')[1];
	let i = rest.indexOf('/usr/bin/env') + 2; const envPairs = [];
	while (i < rest.length && rest[i].includes('=')) envPairs.push(rest[i++]);
	const env = Object.fromEntries(envPairs.map((e) => { const eq = e.indexOf('='); return [e.slice(0, eq), e.slice(eq + 1)]; }));
	const child = spawn(rest[i], rest.slice(i + 1), { cwd, env, detached: true, stdio: 'ignore' }); child.unref();
	const nextId = '%' + (Math.max(9, ...Object.values(panes).filter((p) => p.id !== '%888').map((p) => Number(p.id.slice(1)))) + 1);
	const sec = Math.floor(Date.now() / 1000);
	panes[n] = { id: nextId, pid: child.pid, token: tok, cwd, created: sec, activity: sec, screen: ${JSON.stringify(geminiComposer)} };
	save(panes); process.exit(0);
} else if (cmd === 'if-shell') {
	const f = find(); if (!f) process.exit(1);
	const [n, p] = f, cond = rest[rest.indexOf('-t') + 2], act = rest[rest.indexOf('-t') + 3];
	const attOk = (cond.match(/HARNESS_TRACKER_ATTEMPT\\},([^}\\s]+)/)?.[1] ?? '') === p.token;
	const rawOk = !cond.includes('pane_current_command') || cond.match(/#\\{==:[^,]+,([^}]+)\\}/)?.[1] === line(n, p);
	const sesMatch = cond.match(/session_name\\},([^}\\s]+)/)?.[1];
	if (!attOk || !rawOk || (sesMatch && sesMatch !== n)) process.exit(0);
	if (act.includes('tracker-session-verified')) process.stdout.write('tracker-session-verified\\n');
	else if (act.includes('kill-session')) { delete panes[n]; save(panes); process.stdout.write(act.includes('stopped') ? 'tracker-session-stopped\\n' : 'tracker-session-closed\\n'); }
} else process.exit(2);
`;
}

function setupGeminiFixture(root: string) {
	const repo = join(root, 'repo');
	mkdirSync(repo, { recursive: true });
	const git = (...args: string[]) =>
		execFileSync('/usr/bin/git', ['-C', repo, ...args], {
			env: { ...process.env, GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 't@e.com', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 't@e.com' }
		});
	git('init', '-q');
	git('commit', '--allow-empty', '-m', 'Gemini close fixture');
	const statePath = join(root, 'gemini-panes.json');
	const pidsLedger = join(root, 'pids-ledger.json');
	const { config } = managedFixtureBindings(root);
	const tmux = join(root, 'tmux-gemini');
	const agy = join(root, 'agy');
	writeFileSync(tmux, `#!${process.execPath}\n${managedGeminiTmuxScript(statePath)}`, { mode: 0o700 });
	writeFileSync(agy, `#!${process.execPath}\n${mockAgyProgram(pidsLedger)}`, { mode: 0o700 });
	const manualProc = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' });
	manualProc.unref();
	const nowSec = Math.floor(Date.now() / 1000);
	writeFileSync(statePath, JSON.stringify({
		'manual-work': { id: '%888', pid: manualProc.pid!, token: 'not-managed', cwd: repo, created: nowSec, activity: nowSec, screen: geminiComposer }
	}));
	const hostPlatform = process.platform === 'darwin' ? 'macos' : 'linux';
	const base = managedForegroundConfig(repo, config, hostPlatform);
	if (base.hostEffects?.mode !== 'active' || !base.hostEffects.launch) throw new Error('expected active launch');
	const active = base.hostEffects;
	let clock = Date.now();
	const database = new DatabaseSync(':memory:');
	const runtime = new TrackerNativeRuntimeService(database, {
		...onIdleHost(trackerNodeRuntime({
			...base,
			hostEffects: {
				...active, watchdog: { tmux },
				launch: { ...active.launch!, maxConcurrent: 2, managed: { ...config, tmux, native: { ...config.native, agy } }, repositories: { Harness: { repo, platform: hostPlatform, nativeBackend: true } } }
			}
		})),
		now: () => clock
	});
	return { runtime, database, statePath, pidsLedger, manualPid: manualProc.pid!, getClock: () => clock, addClock: (ms: number) => (clock += ms) };
}

function mockAgyProgram(pidsLedger: string) {
	return `const { spawn } = require('node:child_process');
const fs = require('node:fs');
if (process.argv[2] === 'models') { process.stdout.write('gemini-4-hydrogen-low Gemini 4 Hydrogen (Low)\\n'); process.exit(0); }
if (process.argv[2] === 'usage') { process.stdout.write(JSON.stringify({ status: 'SUCCESS', response: 'Gemini Models\\tWeekly Limit Remaining\\t100%\\nGemini Models\\tFive Hour Limit Remaining\\t100%' })); process.exit(0); }
const grand = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' });
grand.unref();
const ledger = fs.existsSync(${JSON.stringify(pidsLedger)}) ? JSON.parse(fs.readFileSync(${JSON.stringify(pidsLedger)}, 'utf8')) : {};
ledger[process.env.TRACKER_ITEM_ID] = { sh: process.ppid, agent: process.pid, grand: grand.pid };
fs.writeFileSync(${JSON.stringify(pidsLedger)}, JSON.stringify(ledger));
if (process.env.TRACKER_ITEM_ID.startsWith('gem2')) process.exit(3);
setInterval(() => {}, 1000);
`;
}

async function finishOutcome(
	runtime: TrackerNativeRuntimeService,
	{ id, outcome, advance }: { id: string; outcome: string; advance: (ms: number) => Promise<void> }
) {
	const post = (path: string, body = {}) =>
		runtime.items.handle(new Request(`http://tracker-fixture.invalid${path}`, { method: 'POST', body: JSON.stringify(body) }));
	if (outcome === 'done') {
		await post(`/items/${id}/note`, { text: 'final note before done' });
		await post(`/items/${id}/done`);
	} else if (outcome === 'blocked') {
		await post(`/items/${id}/block`, { reason: 'Need Gemini decision' });
	} else if (outcome === 'failed') {
		await delay(200);
	} else if (outcome === 'abandoned') {
		await runtime.items.handle(new Request(`http://tracker-fixture.invalid/items/${id}`, { method: 'DELETE' }));
	} else if (outcome === 'stopped') {
		await runtime.scheduler!.stop(id, new AbortController().signal);
	}
	await advance(5_000);
}

export async function verifyGeminiCloseAllOutcomes(root: string) {
	const ctx = setupGeminiFixture(root);
	const signal = new AbortController().signal;
	const cleanup = [ctx.manualPid];
	const advance = async (ms: number) => {
		const clock = ctx.addClock(ms);
		const panes = JSON.parse(readFileSync(ctx.statePath, 'utf8')) as Record<string, { activity: number }>;
		for (const e of Object.values(panes)) if (clock / 1000 - e.activity < 0) e.activity = Math.floor(clock / 1000);
		writeFileSync(ctx.statePath, JSON.stringify(panes));
		await ctx.runtime.watchdog!.tick(signal);
		await ctx.runtime.scheduler!.tick(signal);
	};
	try {
		for (const [index, outcome] of (['done', 'blocked', 'failed', 'abandoned', 'stopped'] as const).entries()) {
			const id = `gem${index}000001`.slice(0, 10);
			ctx.runtime.store.appendLocal({ itemId: id, fields: { title: `Gemini ${outcome}`, kind: 'task', status: 'open', project: 'Harness', model: 'gemini-4-hydrogen:low' } });
			await ctx.runtime.items.handle(new Request(`http://tracker-fixture.invalid/items/${id}/launch`, { method: 'POST', body: '{}' }));
			await advance(0);
			for (let i = 0; i < 40 && (!existsSync(ctx.pidsLedger) || !JSON.parse(readFileSync(ctx.pidsLedger, 'utf8'))[id]); i++) await delay(50);
			const pids = JSON.parse(readFileSync(ctx.pidsLedger, 'utf8'))[id] as { sh: number; agent: number; grand: number };
			cleanup.push(pids.sh, pids.agent, pids.grand);
			await advance(5_000);
			const firstRun = ctx.database.prepare('SELECT id FROM runs WHERE item_id = ? ORDER BY id LIMIT 1').get(id) as { id: number };
			const pane = `auto-${id.slice(0, 6)}-r${firstRun.id}`;
			const s1 = JSON.parse(readFileSync(ctx.statePath, 'utf8'));
			s1[pane].created = Math.floor((ctx.getClock() - 5_000) / 1000);
			s1[pane].activity = Math.floor(ctx.getClock() / 1000);
			writeFileSync(ctx.statePath, JSON.stringify(s1));
			await finishOutcome(ctx.runtime, { id, outcome, advance });
			expect(ctx.database.prepare('SELECT state, outcome FROM runs WHERE id = ?').get(firstRun.id)).toEqual({
				state: 'finished',
				outcome: outcome === 'stopped' ? 'abandoned' : outcome
			});
			await advance(50_000);
			const remaining = Object.keys(JSON.parse(readFileSync(ctx.statePath, 'utf8')));
			expect(remaining).not.toContain(pane);
			expect(remaining).toContain('manual-work');
			expect([pidAlive(pids.sh), pidAlive(pids.agent), pidAlive(pids.grand), pidAlive(ctx.manualPid)]).toEqual([false, false, false, true]);
			if (outcome === 'failed') await ctx.runtime.items.handle(new Request(`http://tracker-fixture.invalid/items/${id}/unlaunch`, { method: 'POST', body: '{}' }));
		}
	} finally {
		cleanupPids(cleanup);
		ctx.database.close();
	}
}

export async function verifyWatchdogClosesFinishedPane(
	hub: TrackerSlotFixture,
	{ item, pane, idle, noon }: { item: string; pane: string; idle: string; noon: number }
) {
	const signal = new AbortController().signal;
	const manual = 'leak00-manual';
	const minute = 60_000;
	hub.queue('live000001', 'claude-sonnet-5-5:high');
	hub.change(manual, { id: '%777', created: noon / 1000, activity: noon / 1000, screen: idle });
	await hub.request(`/items/${item}/done`);
	await hub.advance(5_000);
	hub.database.prepare("UPDATE runs SET cli = 'gemini', model = 'gemini-4-hydrogen' WHERE item_id = ?").run(item);
	expect(hub.runs(item)).toEqual([{ state: 'finished', outcome: 'done' }]);
	expect(hub.runs('live000001')).toEqual([{ state: 'running', outcome: null }]);
	hub.change(pane, { unkillable: true });
	let watchNow = hub.now() + 6 * minute;
	const watchdog = trackerHostWatchdog(
		hub.runtime.store,
		{ tmux: hub.tmux },
		{ now: () => watchNow, automaticEnabled: () => true, slotCap: 1 }
	);
	await watchdog.tick(signal);
	expect(hub.panes()).toContain(pane);
	expect(watchdog.alerts().filter(({ kind }) => kind === 'finished-run-pane')).toHaveLength(1);
	hub.change(pane, { unkillable: false });
	watchNow += 2 * minute;
	await watchdog.tick(signal);
	expect(hub.panes()).not.toContain(pane);
	expect(watchdog.alerts().filter(({ kind }) => kind === 'finished-run-pane')).toEqual([]);
	expect(hub.panes()).toContain('auto-live00-r2');
	expect(hub.panes()).toContain(manual);
}
