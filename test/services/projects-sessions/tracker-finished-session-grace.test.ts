import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test, vi } from 'vitest';
import { TrackerTmuxAdapter } from '../../../src/adapters/projects-sessions/TrackerTmuxAdapter';
import { ensureTrackerRunSchema } from '../../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import type { WatchdogPane } from '../../../src/services/projects-sessions/WatchdogPaneService.types';
import { closeFinishedTrackerSessions } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerFinishedSessions';
import { readTrackerSlotState } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerSlotInvariants';
import { withTempDir } from '../../support/temporary';

const minute = 60_000;
const baseTime = Date.parse('2026-12-11T05:00:00Z');

function seedFinishedRun(
	database: TrackerPersistenceService['database'],
	store: TrackerPersistenceService
) {
	ensureTrackerRunSchema(database);
	store.appendLocal({
		itemId: '19tr3kp2xe',
		fields: { title: 'GitHub #2635', kind: 'task', status: 'done' }
	});
	database
		.prepare(
			`INSERT INTO runs (id, item_id, auto_token, attempt, cli, rung, model, state, outcome,
			queued_at, started_at, ended_at, tmux, watch_pane, session_id)
		VALUES (3942, '19tr3kp2xe', 'tok-1', 1, 'gemini', 'gemini-4-neon', 'gemini-4-neon',
			'finished', 'done', ?, ?, ?, 'auto-19tr3k-r3942', 'harness-daniel-primary-mbp:%9', NULL)`
		)
		.run(baseTime - 10 * minute, baseTime - 9 * minute, baseTime);
}

function finishedPane(overrides: Partial<WatchdogPane> = {}): WatchdogPane {
	return {
		key: 'harness-daniel-primary-mbp:%9',
		name: 'auto-19tr3k-r3942',
		ready: true,
		readable: true,
		live: true,
		attached: false,
		runnerSocket: true,
		createdAt: baseTime - 9 * minute,
		activity: baseTime,
		currentCommand: 'agy',
		screen: 'Final summary printed without matching empty composer\n',
		x: 0,
		y: 1,
		...overrides
	};
}

test(
	'force-closes a silent finished Gemini pane and reaps its detached process before the leak threshold',
	{ timeout: 10_000 },
	() => withTempDir('finished-gemini-', proveFinishedGeminiCleanup)
);

async function proveFinishedGeminiCleanup(root: string) {
	const database = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(database, 'daniel-primary-mbp', {
		now: () => baseTime,
		databaseId: () => 'fixture-finished'
	});
	const paneProcess = spawn(process.execPath, ['-e', geminiPaneProcess], {
		stdio: ['ignore', 'pipe', 'ignore']
	});
	const exited = once(paneProcess, 'exit');
	try {
		const [reportedPid] = await once(paneProcess.stdout, 'data', {
			signal: AbortSignal.timeout(3_000)
		});
		const geminiPid = Number(String(reportedPid).trim());
		try {
			await finishGeminiPane({ root, store, panePid: paneProcess.pid! });
			await exited;
			await expect.poll(() => processAlive(geminiPid), { timeout: 1_000 }).toBe(false);
		} finally {
			if (processAlive(geminiPid)) process.kill(geminiPid, 'SIGKILL');
		}
	} finally {
		paneProcess.kill();
		await exited;
		database.close();
	}
}

async function finishGeminiPane({
	root,
	store,
	panePid
}: {
	root: string;
	store: TrackerPersistenceService;
	panePid: number;
}) {
	const { database } = store;
	seedFinishedRun(database, store);
	const pane = finishedPane({ key: `default:71:${(baseTime - 9 * minute) / 1000}:${panePid}:%9` });
	database.prepare('UPDATE runs SET watch_pane = ?').run(pane.key);
	const tmux = new TrackerTmuxAdapter({
		executable: fixtureTmux(root, pane, panePid),
		node: store.node
	});

	// At 3 minutes after finish (under the 5-minute watchdog limit), force-close must fire.
	const atThreeMinutes = baseTime + 3 * minute;
	await closeFinishedTrackerSessions(
		store,
		{ tmux, panes: [pane], node: 'daniel-primary-mbp', now: atThreeMinutes },
		new AbortController().signal
	);
	expect(store.opsSince(1, 10)).toEqual([
		expect.objectContaining({
			fields: { 'note+': expect.stringContaining('Closed finished run session') }
		})
	]);
	const slots = readTrackerSlotState(store, [], { now: baseTime + 6 * minute, cap: 8 });
	expect(slots.violations).toEqual([]);
}

const geminiPaneProcess = `
const child = require('node:child_process').spawn(process.execPath, ['-e',
  "process.on('SIGTERM', () => {}); setTimeout(() => process.exit(0), 15000)"],
  { detached: true, stdio: 'ignore' });
child.unref();
console.log(child.pid);
setTimeout(() => process.exit(0), 15000);
`;

function fixtureTmux(root: string, pane: WatchdogPane, pid: number): string {
	const row = [
		pane.name,
		pane.createdAt / 1000,
		71,
		'%9',
		pid,
		pane.activity / 1000,
		pane.x,
		pane.y,
		0,
		0,
		0,
		0,
		1,
		1,
		'agy'
	].join('|');
	const executable = join(root, 'tmux');
	writeFileSync(
		executable,
		`#!${process.execPath}
const command = process.argv[4];
if (command === 'list-panes' || command === 'display-message') console.log(${JSON.stringify(row)});
else if (command === 'capture-pane') process.stdout.write(${JSON.stringify(pane.screen)});
else if (command === 'if-shell' && process.argv.at(-1).includes('kill-session')) {
  process.kill(${pid}, 'SIGHUP');
  console.log('tracker-session-closed');
} else process.exit(2);
`,
		{ mode: 0o700 }
	);
	return executable;
}

function processAlive(pid: number): boolean {
	if (!Number.isSafeInteger(pid) || pid <= 1) throw new Error('Invalid Gemini fixture PID');
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

test('keeps an attached finished pane open even after 3 minutes', async () => {
	const database = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(database, 'daniel-primary-mbp', {
		now: () => baseTime,
		databaseId: () => 'fixture-finished-attached'
	});
	try {
		seedFinishedRun(database, store);
		const closeIdle = vi.fn().mockResolvedValue(true);
		const tmux = { closeIdle } as unknown as TrackerTmuxAdapter;
		await closeFinishedTrackerSessions(
			store,
			{
				tmux,
				panes: [finishedPane({ attached: true })],
				node: 'daniel-primary-mbp',
				now: baseTime + 3 * minute
			},
			new AbortController().signal
		);
		expect(closeIdle).not.toHaveBeenCalled();
	} finally {
		database.close();
	}
});
