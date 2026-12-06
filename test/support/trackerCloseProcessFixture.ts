import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { expect } from 'vitest';
import { TrackerTmuxAdapter } from '../../src/adapters/projects-sessions/TrackerTmuxAdapter';
import { trackerManagedToken } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedLaunchReceipt';
import { stopManagedRun } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerTmuxClose';

export function pidAlive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

export function cleanupPids(pids: readonly number[]) {
	for (const pid of pids) {
		try { process.kill(pid, 'SIGKILL'); } catch { /* Already gone. */ }
	}
}

async function spawnMockTree(attemptDir: string, token: string, ignoreTerm = false) {
	mkdirSync(attemptDir, { recursive: true });
	const pidsFile = join(attemptDir, 'pids.json');
	const agentFile = join(attemptDir, 'agent.cjs');
	const script = join(attemptDir, 'launch.sh');
	writeFileSync(agentFile, mockAgentSource(pidsFile, ignoreTerm));
	writeFileSync(
		script,
		`#!/bin/sh\nexec >/dev/null 2>&1\n${JSON.stringify(process.execPath)} ${JSON.stringify(agentFile)} "$1/brief.md"\n`,
		{ mode: 0o700 }
	);
	const child = spawn('/bin/sh', [script, attemptDir, token], { detached: true, stdio: 'ignore' });
	child.unref();
	for (let i = 0; i < 60 && !existsSync(pidsFile); i++) await delay(50);
	return JSON.parse(readFileSync(pidsFile, 'utf8')) as { sh: number; agent: number; grand: number };
}

function mockAgentSource(pidsFile: string, ignoreTerm: boolean) {
	return `${ignoreTerm ? "process.on('SIGTERM', () => {});\n" : ''}const { spawn } = require('node:child_process');
const { writeFileSync } = require('node:fs');
const grand = spawn(process.execPath, ['-e', ${JSON.stringify(ignoreTerm ? "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)" : 'setInterval(() => {}, 1000)')}], {
	detached: true, stdio: 'ignore'
});
grand.unref();
writeFileSync(${JSON.stringify(pidsFile)}, JSON.stringify({
	sh: process.ppid, agent: process.pid, grand: grand.pid
}));
setInterval(() => {}, 1000);
`;
}

export async function verifyCloseIdleAndStopProcessTree(root: string) {
	const node = 'daniel-primary-mbp';
	const itemId = 'gem1000001';
	const key = JSON.stringify([itemId, 'auto-1', 1]);
	const token = trackerManagedToken(node, key);
	const attemptDir = join(root, token);
	const otherToken = trackerManagedToken(node, JSON.stringify(['other00001', 'auto-2', 1]));
	const pids = await spawnMockTree(attemptDir, token);
	const otherPids = await spawnMockTree(join(root, otherToken), otherToken);
	const unrelated = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' });
	unrelated.unref();
	const stateFile = join(root, 'tmux-state.json');
	const executable = join(root, 'tmux-close-fixture');
	writeFileSync(executable, `#!${process.execPath}\n${closeTmuxFixture(stateFile)}`, { mode: 0o700 });
	writeFileSync(join(attemptDir, 'receipt.json'), JSON.stringify({ node, key, itemId, runId: 7, token, tmux: 'auto-gem100-r7', issuedAt: 1_800_000_000_000 }));
	try {
		await proveCloseGuards({ executable, node, stateFile, token, otherToken, pids, unrelated: unrelated.pid! });
		await proveCloseAndStopTree({ root, executable, node, stateFile, itemId, attemptDir, token, otherToken, pids, otherPids, unrelated: unrelated.pid! });
		await proveMb2AquaSigkill({ root, executable, stateFile });
	} finally {
		cleanupPids([pids.sh, pids.agent, pids.grand, otherPids.sh, otherPids.agent, otherPids.grand, unrelated.pid!]);
	}
}

async function proveCloseGuards(input: { executable: string; node: string; stateFile: string; token: string; otherToken: string; pids: { sh: number; agent: number; grand: number }; unrelated: number }) {
	const { executable, node, stateFile, token, otherToken, pids, unrelated } = input;
	const tmux = new TrackerTmuxAdapter({ executable, node });
	const signal = new AbortController().signal;
	writeFileSync(
		stateFile,
		JSON.stringify({
			'auto-gem100-r7': { id: '%7', pid: pids.sh, token: otherToken, screen: 'MOCK\n' },
			'daniel-work': { id: '%8', pid: unrelated, token, screen: 'MOCK\n' }
		})
	);
	const scanned = await tmux.scan(signal, /^(?:auto-gem100-r7|daniel-work)$/);
	for (const pane of scanned) {
		await expect(
			tmux.closeIdle({ pane, cli: 'gemini', attempt: token, force: true, stillComplete: () => true }, signal)
		).resolves.toBe(false);
	}
	expect(pidAlive(pids.sh) && pidAlive(pids.agent) && pidAlive(pids.grand) && pidAlive(unrelated)).toBe(true);
	writeFileSync(stateFile, JSON.stringify({ 'auto-gem100-r7': { id: '%7', pid: unrelated, token, screen: 'MOCK\n' } }));
	const [mismatchPane] = await tmux.scan(signal);
	await expect(
		tmux.closeIdle({ pane: mismatchPane, cli: 'gemini', attempt: token, force: true, stillComplete: () => true }, signal)
	).resolves.toBe(true);
	expect(pidAlive(unrelated)).toBe(true);
}

async function proveCloseAndStopTree(input: {
	root: string;
	executable: string;
	node: string;
	stateFile: string;
	itemId: string;
	attemptDir: string;
	token: string;
	otherToken: string;
	pids: { sh: number; agent: number; grand: number };
	otherPids: { sh: number; agent: number; grand: number };
	unrelated: number;
}) {
	const { root, executable, node, stateFile, itemId, attemptDir, token, otherToken, pids, otherPids, unrelated } = input;
	const tmux = new TrackerTmuxAdapter({ executable, node });
	const signal = new AbortController().signal;
	writeFileSync(
		stateFile,
		JSON.stringify({
			'auto-gem100-r7': { id: '%7', pid: pids.sh, token, screen: 'MOCK\n' },
			'auto-other0-r1': { id: '%9', pid: otherPids.sh, token: otherToken, screen: 'MOCK\n' }
		})
	);
	const [liveManaged] = (await tmux.scan(signal)).filter((p) => p.name === 'auto-gem100-r7');
	await expect(
		tmux.closeIdle({ pane: liveManaged, cli: 'gemini', attempt: token, force: true, stillComplete: () => true }, signal)
	).resolves.toBe(true);
	expect([pidAlive(pids.sh), pidAlive(pids.agent), pidAlive(pids.grand)]).toEqual([false, false, false]);
	expect(pidAlive(otherPids.sh) && pidAlive(otherPids.agent) && pidAlive(otherPids.grand)).toBe(true);

	const stopPids = await spawnMockTree(attemptDir, token);
	writeFileSync(stateFile, JSON.stringify({ 'auto-gem100-r7': { id: '%7', pid: stopPids.sh, token, screen: 'MOCK\n' } }));
	const run = {
		id: 7, revision: 1, item_id: itemId, auto_token: 'auto-1', launch_source: 'manual', attempt: 1,
		escalated_from: null, node, rung: 'hydrogen', cli: 'gemini', model: 'gemini-4-hydrogen',
		effort: null, pinned: false, kind: 'task', project: 'Harness', reason: null, state: 'running',
		outcome: null, failure_reason: null, queued_at: 1_800_000_000_000, started_at: 1_800_000_000_000,
		ended_at: null, eta_at: null, session_id: token, tmux: 'auto-gem100-r7'
	} as const;
	try {
		await expect(stopManagedRun({ directory: root, tmux: executable }, run, signal)).resolves.toBe(true);
		expect([pidAlive(stopPids.sh), pidAlive(stopPids.agent), pidAlive(stopPids.grand)]).toEqual([false, false, false]);
		expect(pidAlive(otherPids.sh) && pidAlive(otherPids.agent) && pidAlive(otherPids.grand) && pidAlive(unrelated)).toBe(true);
	} finally {
		cleanupPids([stopPids.sh, stopPids.agent, stopPids.grand]);
	}
}

async function proveMb2AquaSigkill({ root, executable, stateFile }: { root: string; executable: string; stateFile: string }) {
	const node = 'harbor-mbp-2';
	const socket = 'tracker-claude-aqua';
	const itemId = 'mb2gem0001';
	const key = JSON.stringify([itemId, 'auto-mb2', 1]);
	const token = trackerManagedToken(node, key);
	const attemptDir = join(root, token);
	const pids = await spawnMockTree(attemptDir, token, true);
	writeFileSync(
		join(attemptDir, 'receipt.json'),
		JSON.stringify({ node, key, itemId, runId: 12, token, tmux: 'auto-mb2gem-r12', socket, issuedAt: 1_800_000_000_000 })
	);
	try {
		const tmux = new TrackerTmuxAdapter({ executable, node });
		const signal = new AbortController().signal;
		writeFileSync(stateFile, JSON.stringify({ 'auto-mb2gem-r12': { id: '%12', pid: pids.sh, token, socket, screen: 'MOCK\n' } }));
		const [aquaPane] = await tmux.scan(signal);
		expect(aquaPane?.key.startsWith(`${socket}:`)).toBe(true);
		await expect(tmux.closeIdle({ pane: aquaPane, cli: 'gemini', attempt: token, force: true, stillComplete: () => true }, signal)).resolves.toBe(true);
		expect([pidAlive(pids.sh), pidAlive(pids.agent), pidAlive(pids.grand)]).toEqual([false, false, false]);
		expect(JSON.parse(readFileSync(stateFile, 'utf8'))).toEqual({});
	} finally {
		cleanupPids([pids.sh, pids.agent, pids.grand]);
	}
}

function closeTmuxFixture(stateFile: string) {
	return `
const fs = require('node:fs');
const args = process.argv.slice(2);
const state = JSON.parse(fs.readFileSync(${JSON.stringify(stateFile)}, 'utf8'));
const socket = args[0] === '-L' ? args[1] : 'default';
const cmdIndex = args[0] === '-L' ? 2 : 0;
const cmd = args[cmdIndex];
const rest = args.slice(cmdIndex + 1);
const onSocket = Object.entries(state).filter(([, s]) => (s.socket ?? 'default') === socket);
const line = (n, s) => [n, 1800000000, 71, s.id, s.pid, 1800000000, 2, 2, 0, 0, 0, 0, 1, 1, 'sh'].join('|');
const targetArg = rest.includes('-t') ? rest[rest.indexOf('-t') + 1] : '';
const find = () => { const c = targetArg.replace(/^=/, ''); return onSocket.find(([n, s]) => n === c || s.id === c); };
if (cmd === 'list-panes') {
	const fmt = rest[rest.indexOf('-F') + 1] ?? '';
	if (!targetArg) {
		if (!onSocket.length) { process.stderr.write('no server running on ' + socket); process.exit(1); }
		process.stdout.write(onSocket.map(([n, s]) => line(n, s)).join('\\n') + '\\n');
	}
	else {
		const f = find(); if (!f) { process.stderr.write('can\\'t find session: ' + targetArg); process.exit(1); }
		process.stdout.write((fmt === '#{pane_id}' ? f[1].id : fmt.includes('pane_pid') ? f[1].id + '|' + f[1].pid : line(f[0], f[1])) + '\\n');
	}
} else if (cmd === 'capture-pane') { const f = find(); process.stdout.write(f ? f[1].screen : ''); }
else if (cmd === 'display-message') { const f = find(); if (!f) process.exit(1); process.stdout.write(line(f[0], f[1]) + '\\n'); }
else if (cmd === 'show-environment') { const f = find(); if (!f) { process.stderr.write('no such session: ' + targetArg); process.exit(1); } process.stdout.write('HARNESS_TRACKER_ATTEMPT=' + f[1].token + '\\n'); }
else if (cmd === 'if-shell') {
	const f = find(); if (!f) process.exit(1);
	const [n, s] = f, cond = rest[rest.indexOf('-t') + 2], act = rest[rest.indexOf('-t') + 3];
	const attOk = (cond.match(/HARNESS_TRACKER_ATTEMPT\\},([^}\\s]+)/)?.[1] ?? '') === s.token;
	const rawOk = !cond.includes('pane_current_command') || cond.match(/#\\{==:[^,]+,([^}]+)\\}/)?.[1] === line(n, s);
	const sesMatch = cond.match(/session_name\\},([^}\\s]+)/)?.[1];
	if (!attOk || !rawOk || (sesMatch && sesMatch !== n)) process.exit(0);
	if (act.includes('tracker-session-verified')) process.stdout.write('tracker-session-verified\\n');
	else if (act.includes('kill-session')) { delete state[n]; fs.writeFileSync(${JSON.stringify(stateFile)}, JSON.stringify(state)); process.stdout.write(act.includes('stopped') ? 'tracker-session-stopped\\n' : 'tracker-session-closed\\n'); }
} else process.exit(2);
`;
}
