import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { trackerManagedToken } from '../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedLaunchReceipt';
import { ensureTrackerRunSchema } from '../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import type { WatchdogPane } from '../../src/services/projects-sessions/WatchdogPaneService.types';

const fakeAgentScript = `
const { spawn } = require('node:child_process');
process.on('SIGHUP', () => {});
process.on('SIGTERM', () => {});
const child = spawn(process.execPath, ['-e',
	"process.on('SIGHUP', () => {}); process.on('SIGTERM', () => {}); setTimeout(() => process.exit(0), 25000)"],
	{ detached: true, stdio: 'ignore' });
child.unref();
console.log(JSON.stringify({ agentPid: process.pid, childPid: child.pid }));
setTimeout(() => process.exit(0), 25000);
`;

const fakeLaunchScript = `#!/bin/sh
run_dir=$1; token=$2; shift 2
trap 'exit 129' HUP
"$@"
`;

export interface FakeRunTree {
	shPid: number;
	agentPid: number;
	childPid: number;
	token: string;
	cleanup(): void;
}

export function processAlive(pid: number): boolean {
	if (!Number.isSafeInteger(pid) || pid <= 1) throw new Error('Invalid fixture PID');
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

export function writeFixtureTmux(root: string, pane: WatchdogPane, pid: number): string {
	const { name, createdAt, activity, x, y, currentCommand, screen } = pane;
	const row = `${name}|${createdAt / 1000}|71|%9|${pid}|${activity / 1000}|${x}|${y}|0|0|0|0|1|1|${currentCommand ?? 'agy'}`;
	const executable = join(root, 'tmux');
	const body = [
		`#!${process.execPath}`,
		'const command = process.argv[4];',
		`if (command === 'list-panes' || command === 'display-message') console.log(${JSON.stringify(row)});`,
		`else if (command === 'capture-pane') process.stdout.write(${JSON.stringify(screen)});`,
		`else if (command === 'if-shell' && process.argv.at(-1).includes('kill-session')) { process.kill(${pid}, 'SIGHUP'); console.log('tracker-session-closed'); }`,
		'else process.exit(2);'
	].join('\n');
	writeFileSync(executable, body, { mode: 0o700 });
	return executable;
}

export function writeManagedAttempt(
	stateDir: string,
	input: { node: string; runId: number; itemId: string; autoToken: string; issuedAt: number }
) {
	chmodSync(stateDir, 0o700);
	const key = JSON.stringify([input.itemId, input.autoToken, 1]);
	const token = trackerManagedToken(input.node, key);
	const runDir = join(stateDir, token);
	mkdirSync(runDir, { mode: 0o700, recursive: true });
	const script = join(runDir, 'launch.sh');
	const brief = join(runDir, 'brief.md');
	writeFileSync(script, fakeLaunchScript, { mode: 0o700 });
	writeFileSync(brief, `Brief for ${input.itemId}\n`, { mode: 0o600 });
	const receipt = {
		...input,
		key,
		token,
		tmux: `auto-${input.itemId.slice(0, 6)}-r${input.runId}`
	};
	writeFileSync(join(runDir, 'receipt.json'), JSON.stringify(receipt), { mode: 0o600 });
	return { token, runDir, script, brief };
}

export async function spawnFakeRunTree(
	stateDir: string,
	input: { node: string; runId: number; itemId: string; autoToken: string; issuedAt: number }
): Promise<FakeRunTree> {
	const { token, runDir, script, brief } = writeManagedAttempt(stateDir, input);
	const sh = spawn(
		'/bin/sh',
		[script, runDir, token, process.execPath, '-e', fakeAgentScript, brief],
		{
			stdio: ['ignore', 'pipe', 'ignore']
		}
	);
	const [line] = await once(sh.stdout, 'data', { signal: AbortSignal.timeout(5_000) });
	const { agentPid, childPid } = JSON.parse(String(line).trim()) as {
		agentPid: number;
		childPid: number;
	};
	const shPid = sh.pid!;
	return {
		shPid,
		agentPid,
		childPid,
		token,
		cleanup() {
			for (const pid of [childPid, agentPid, shPid]) {
				try {
					if (processAlive(pid)) process.kill(pid, 'SIGKILL');
				} catch {
					// Already exited.
				}
			}
		}
	};
}

export function writeEmptyTmux(root: string): string {
	const executable = join(root, 'empty-tmux');
	const body = [
		`#!${process.execPath}`,
		"if (['list-panes', 'list-sessions', 'list-windows'].includes(process.argv[4])) process.exit(0);",
		"process.stderr.write('no server running on fixture\\n'); process.exit(1);"
	].join('\n');
	writeFileSync(executable, body, { mode: 0o700 });
	return executable;
}

export function writeFakeHarnessBin(root: string): string {
	const binDir = join(root, 'bin');
	mkdirSync(binDir, { mode: 0o700, recursive: true });
	writeFileSync(join(binDir, 'harness'), '#!/bin/sh\nexit 0\n', { mode: 0o700 });
	return binDir;
}

export function openFinishedRunStore(node: string, databaseId: string, now: number) {
	const database = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(database, node, {
		now: () => now,
		databaseId: () => databaseId
	});
	ensureTrackerRunSchema(database);
	return { database, store };
}

export function finishedRunPane(
	baseTime: number,
	overrides: Partial<WatchdogPane> = {}
): WatchdogPane {
	return {
		key: 'harness-daniel-primary-mbp:%9',
		name: 'auto-19tr3k-r3942',
		ready: true,
		readable: true,
		live: true,
		attached: false,
		runnerSocket: true,
		createdAt: baseTime - 9 * 60_000,
		activity: baseTime,
		currentCommand: 'agy',
		screen: 'Final summary printed without matching empty composer\n',
		x: 0,
		y: 1,
		...overrides
	};
}

interface SeededRunSpec {
	node?: string;
	id: number;
	itemId: string;
	autoToken: string;
	cli: string;
	state: 'finished' | 'running';
	startedAt: number;
	endedAt: number | null;
}

export async function spawnSeededRun(
	stateDir: string,
	store: TrackerPersistenceService,
	spec: SeededRunSpec & { node: string }
): Promise<FakeRunTree> {
	const tree = await spawnFakeRunTree(stateDir, {
		...spec,
		runId: spec.id,
		issuedAt: spec.startedAt
	});
	insertRunRow(store, {
		...spec,
		outcome: spec.state === 'finished' ? 'done' : null,
		token: tree.token
	});
	return tree;
}

export function insertRunRow(
	store: TrackerPersistenceService,
	row: SeededRunSpec & { outcome: string | null; token: string | null }
) {
	store.appendLocal({
		itemId: row.itemId,
		fields: {
			title: `Fixture ${row.itemId}`,
			kind: 'task',
			status: row.state === 'finished' ? 'done' : 'in_progress'
		}
	});
	const tmux = `auto-${row.itemId.slice(0, 6)}-r${row.id}`;
	store.database
		.prepare(
			`INSERT INTO runs (id, item_id, auto_token, attempt, cli, rung, model, state, outcome,
			queued_at, started_at, ended_at, tmux, session_id)
		VALUES (?, ?, ?, 1, ?, 'gpt-6-luna', 'gpt-6-luna', ?, ?, ?, ?, ?, ?, ?)`
		)
		.run(
			row.id,
			row.itemId,
			row.autoToken,
			row.cli,
			row.state,
			row.outcome,
			row.startedAt - 60_000,
			row.startedAt,
			row.endedAt,
			tmux,
			row.token
		);
}
