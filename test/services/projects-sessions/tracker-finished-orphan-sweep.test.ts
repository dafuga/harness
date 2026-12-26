import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { TrackerTmuxAdapter } from '../../../src/adapters/projects-sessions/TrackerTmuxAdapter';
import { trackerManagedHostLauncher } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedHostLauncher';
import type { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerHostRunner } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostRunner';
import { withTempDir } from '../../support/temporary';
import {
	insertRunRow,
	openFinishedRunStore,
	processAlive,
	writeEmptyTmux,
	writeFakeHarnessBin,
	writeManagedAttempt
} from '../../support/trackerFinishedRunFixture';

const minute = 60_000;
const baseTime = Date.parse('2026-12-11T05:00:00Z');

async function spawnDetachedOrphan(
	runDir: string,
	mode: 'env' | 'cwd',
	fallbackCwd: string
): Promise<{ pid: number; cleanup: () => void }> {
	const worktree = join(runDir, 'worktree');
	const hygiene = join(runDir, 'hygiene');
	mkdirSync(worktree, { mode: 0o700, recursive: true });
	mkdirSync(hygiene, { mode: 0o700, recursive: true });
	const launcher = [
		"const { spawn } = require('node:child_process');",
		"const child = spawn(process.execPath, ['-e',",
		"  \"process.on('SIGHUP', () => {}); process.on('SIGTERM', () => {}); setTimeout(() => process.exit(0), 25000)\"],",
		"  { detached: true, stdio: 'ignore', cwd: process.env.ORPHAN_CWD, env: JSON.parse(process.env.ORPHAN_ENV) });",
		'child.unref(); console.log(child.pid);'
	].join('\n');
	const childEnv =
		mode === 'env'
			? { PATH: process.env.PATH ?? '/usr/bin:/bin', HARNESS_TRACKER_HYGIENE: hygiene }
			: { PATH: process.env.PATH ?? '/usr/bin:/bin' };
	const proc = spawn(process.execPath, ['-e', launcher], {
		stdio: ['ignore', 'pipe', 'ignore'],
		env: {
			...process.env,
			ORPHAN_CWD: mode === 'cwd' ? worktree : fallbackCwd,
			ORPHAN_ENV: JSON.stringify(childEnv)
		}
	});
	const [line] = await once(proc.stdout, 'data', { signal: AbortSignal.timeout(5_000) });
	await once(proc, 'exit', { signal: AbortSignal.timeout(5_000) });
	const pid = Number(String(line).trim());
	return {
		pid,
		cleanup: () => {
			if (processAlive(pid)) process.kill(pid, 'SIGKILL');
		}
	};
}

function seedAttempt(
	stateDir: string,
	store: TrackerPersistenceService,
	spec: { id: number; itemId: string; autoToken: string; state: 'finished' | 'running' }
) {
	const startedAt = baseTime - (spec.state === 'finished' ? 10 : 2) * minute;
	const attempt = writeManagedAttempt(stateDir, {
		node: 'dcnuc3',
		runId: spec.id,
		itemId: spec.itemId,
		autoToken: spec.autoToken,
		issuedAt: startedAt
	});
	insertRunRow(store, {
		...spec,
		cli: 'codex',
		outcome: spec.state === 'finished' ? 'done' : null,
		startedAt,
		endedAt: spec.state === 'finished' ? baseTime - 2 * minute : null,
		token: attempt.token
	});
	return attempt;
}

test.skipIf(process.platform !== 'linux')(
	'periodically sweeps PPID=1 orphaned child processes whose launch shell already exited while preserving live runs',
	{ timeout: 10_000 },
	() => withTempDir('finished-ppid1-sweep-', proveDetachedOrphanSweep)
);

async function proveDetachedOrphanSweep(root: string) {
	const { database, store } = openFinishedRunStore('dcnuc3', 'fixture-ppid1-sweep', baseTime);
	const stateDir = join(root, 'attempts');
	mkdirSync(stateDir, { mode: 0o700 });
	const doneEnv = seedAttempt(stateDir, store, {
		id: 4301,
		itemId: 'orphane123',
		autoToken: 'tok-orphane',
		state: 'finished'
	});
	const doneCwd = seedAttempt(stateDir, store, {
		id: 4302,
		itemId: 'orphanc123',
		autoToken: 'tok-orphanc',
		state: 'finished'
	});
	const live = seedAttempt(stateDir, store, {
		id: 4303,
		itemId: 'liveproc12',
		autoToken: 'tok-liveproc',
		state: 'running'
	});
	const [envOrphan, cwdOrphan, liveChild] = await Promise.all([
		spawnDetachedOrphan(doneEnv.runDir, 'env', root),
		spawnDetachedOrphan(doneCwd.runDir, 'cwd', root),
		spawnDetachedOrphan(live.runDir, 'env', root)
	]);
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
		for (const pid of [envOrphan.pid, cwdOrphan.pid])
			await expect.poll(() => processAlive(pid), { timeout: 2_000 }).toBe(false);
		expect(processAlive(liveChild.pid)).toBe(true);
	} finally {
		for (const proc of [envOrphan, cwdOrphan, liveChild]) proc.cleanup();
		database.close();
	}
}
