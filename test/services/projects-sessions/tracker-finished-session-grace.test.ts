import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { TrackerTmuxAdapter } from '../../../src/adapters/projects-sessions/TrackerTmuxAdapter';
import { trackerManagedHostLauncher } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedHostLauncher';
import type { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { closeFinishedTrackerSessions } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerFinishedSessions';
import { trackerHostRunner } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostRunner';
import { readTrackerSlotState } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerSlotInvariants';
import { withTempDir } from '../../support/temporary';
import {
	finishedRunPane,
	insertRunRow,
	openFinishedRunStore,
	processAlive,
	spawnSeededRun,
	writeEmptyTmux,
	writeFakeHarnessBin,
	writeFixtureTmux
} from '../../support/trackerFinishedRunFixture';

const minute = 60_000;
const baseTime = Date.parse('2026-12-11T05:00:00Z');
const geminiPaneProcess = `
const child = require('node:child_process').spawn(process.execPath, ['-e',
  "process.on('SIGTERM', () => {}); setTimeout(() => process.exit(0), 15000)"],
  { detached: true, stdio: 'ignore' });
child.unref();
console.log(child.pid);
setTimeout(() => process.exit(0), 15000);
`;

function seedFinishedGemini(store: TrackerPersistenceService) {
	insertRunRow(store, {
		id: 3942,
		itemId: '19tr3kp2xe',
		autoToken: 'tok-1',
		cli: 'gemini',
		state: 'finished',
		outcome: 'done',
		startedAt: baseTime - 9 * minute,
		endedAt: baseTime,
		token: null
	});
	store.database
		.prepare("UPDATE runs SET watch_pane = 'harness-daniel-primary-mbp:%9' WHERE id = 3942")
		.run();
}

test(
	'force-closes a silent finished Gemini pane and reaps its detached process before the leak threshold',
	{ timeout: 10_000 },
	() => withTempDir('finished-gemini-', proveFinishedGeminiCleanup)
);

async function proveFinishedGeminiCleanup(root: string) {
	const { database, store } = openFinishedRunStore(
		'daniel-primary-mbp',
		'fixture-finished',
		baseTime
	);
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
			await finishGeminiPane(root, store, paneProcess.pid!);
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

async function finishGeminiPane(root: string, store: TrackerPersistenceService, panePid: number) {
	seedFinishedGemini(store);
	const pane = finishedRunPane(baseTime, {
		key: `default:71:${(baseTime - 9 * minute) / 1000}:${panePid}:%9`
	});
	store.database.prepare('UPDATE runs SET watch_pane = ?').run(pane.key);
	const tmux = new TrackerTmuxAdapter({
		executable: writeFixtureTmux(root, pane, panePid),
		node: store.node
	});
	await closeFinishedTrackerSessions(
		store,
		{ tmux, panes: [pane], node: 'daniel-primary-mbp', now: baseTime + 3 * minute },
		new AbortController().signal
	);
	expect(store.opsSince(1, 10)[0]?.fields).toEqual({
		'note+': expect.stringContaining('Closed finished run session')
	});
	const slots = readTrackerSlotState(store, [], { now: baseTime + 6 * minute, cap: 8 });
	expect(slots.violations).toEqual([]);
}

test('keeps an attached finished pane open even after 3 minutes', async () => {
	const { database, store } = openFinishedRunStore(
		'daniel-primary-mbp',
		'fixture-finished-attached',
		baseTime
	);
	try {
		seedFinishedGemini(store);
		const closeIdle = vi.fn().mockResolvedValue(true);
		await closeFinishedTrackerSessions(
			store,
			{
				tmux: { closeIdle } as unknown as TrackerTmuxAdapter,
				panes: [finishedRunPane(baseTime, { attached: true })],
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

test(
	'terminates the sh parent, agent, and child tree when closing a finished Codex pane',
	{ timeout: 10_000 },
	() => withTempDir('finished-codex-', proveFinishedCodexTreeTeardown)
);

async function proveFinishedCodexTreeTeardown(root: string) {
	const { database, store } = openFinishedRunStore('dcnuc3', 'fixture-finished-codex', baseTime);
	const stateDir = join(root, 'attempts');
	mkdirSync(stateDir, { mode: 0o700 });
	const tree = await spawnSeededRun(stateDir, store, {
		node: 'dcnuc3',
		id: 4102,
		itemId: 'codex12345',
		autoToken: 'tok-codex',
		cli: 'codex',
		state: 'finished',
		startedAt: baseTime - 9 * minute,
		endedAt: baseTime
	});
	try {
		const pane = finishedRunPane(baseTime, {
			key: `default:71:${(baseTime - 9 * minute) / 1000}:${tree.shPid}:%9`,
			name: 'auto-codex1-r4102',
			currentCommand: 'codex',
			screen: 'fixture\n\n› \n\n100% context left\n'
		});
		database.prepare('UPDATE runs SET watch_pane = ? WHERE id = 4102').run(pane.key);
		const tmux = new TrackerTmuxAdapter({
			executable: writeFixtureTmux(root, pane, tree.shPid),
			node: 'dcnuc3'
		});
		await closeFinishedTrackerSessions(
			store,
			{ tmux, panes: [pane], node: 'dcnuc3', now: baseTime + 3 * minute },
			new AbortController().signal
		);
		for (const pid of [tree.shPid, tree.agentPid, tree.childPid])
			await expect.poll(() => processAlive(pid), { timeout: 2_000 }).toBe(false);
	} finally {
		tree.cleanup();
		database.close();
	}
}

test(
	'periodically sweeps orphaned agent trees whose run finished while preserving live runs',
	{ timeout: 10_000 },
	() => withTempDir('finished-sweep-', provePeriodicOrphanSweep)
);

async function provePeriodicOrphanSweep(root: string) {
	const { database, store } = openFinishedRunStore('dcnuc3', 'fixture-orphan-sweep', baseTime);
	const stateDir = join(root, 'attempts');
	mkdirSync(stateDir, { mode: 0o700 });
	const finishedTree = await spawnSeededRun(stateDir, store, {
		node: 'dcnuc3',
		id: 4201,
		itemId: 'orphan1234',
		autoToken: 'tok-orphan',
		cli: 'codex',
		state: 'finished',
		startedAt: baseTime - 10 * minute,
		endedAt: baseTime - 2 * minute
	});
	const liveTree = await spawnSeededRun(stateDir, store, {
		node: 'dcnuc3',
		id: 4202,
		itemId: 'active1234',
		autoToken: 'tok-active',
		cli: 'codex',
		state: 'running',
		startedAt: baseTime - 2 * minute,
		endedAt: null
	});
	try {
		const tmuxPath = writeEmptyTmux(root);
		const driver = trackerManagedHostLauncher(
			{ tmux: tmuxPath, stateDirectory: stateDir, trackerBinDirectory: writeFakeHarnessBin(root) },
			{ client: { node: 'dcnuc3', role: 'spoke', apiPort: 0 } }
		);
		const host = trackerHostRunner(store, driver, () => undefined, {
			tmux: new TrackerTmuxAdapter({ executable: tmuxPath, node: 'dcnuc3' }),
			now: () => baseTime
		});
		await host.runner.refresh(new AbortController().signal, []);
		for (const pid of [finishedTree.shPid, finishedTree.agentPid, finishedTree.childPid])
			await expect.poll(() => processAlive(pid), { timeout: 2_000 }).toBe(false);
		expect(processAlive(liveTree.shPid)).toBe(true);
		expect(processAlive(liveTree.agentPid)).toBe(true);
	} finally {
		finishedTree.cleanup();
		liveTree.cleanup();
		database.close();
	}
}
