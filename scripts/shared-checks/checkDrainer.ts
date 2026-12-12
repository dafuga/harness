// @harness-uid u_sbz3zzk4fx
import { Database } from 'bun:sqlite';
import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, isAbsolute, join, resolve } from 'node:path';
import type { CheckQueue } from './checkQueue';
import { workCheckQueue } from './checkWorker';
import type { CheckWorkerDependencies } from './sharedCheck.types';

/** Run queued batches in this detached process until the queue is empty or another worker holds it. */
export async function drainCheckQueue(
	queue: CheckQueue,
	deps: CheckWorkerDependencies
): Promise<number> {
	let refused = 0;
	while (!deps.signal.aborted) {
		if (await workCheckQueue(queue, deps)) refused = 0;
		else if (++refused > 3) return 0;
		if (!refused && !queue.pending().length) return 0;
		await Bun.sleep(refused ? 1_000 : 250);
	}
	return 130;
}

// The first waiting client starts the worker for everyone, sometimes from a minimal SSH shell.
function drainerEnvironment() {
	const env = { ...process.env };
	const root =
		env.CARGO_HOME && isAbsolute(env.CARGO_HOME) ? env.CARGO_HOME : join(homedir(), '.cargo');
	const bin = join(root, 'bin');
	const path = env.PATH ?? '/usr/bin:/bin';
	if (!bin.includes(delimiter)) {
		const entries = path ? path.split(delimiter) : [];
		env.PATH = [...new Set([bin, ...entries])].join(delimiter);
	}
	return env;
}

/**
 * Start a detached queue worker when requests wait and none holds the latch. The worker runs in its
 * own session with output in the queue's log folder, so stopping the submitting client, or a caller
 * waiting on its stdout, never stops a running batch.
 */
export function startCheckDrainer(queue: CheckQueue, entry: string): string | undefined {
	if (!queue.pending().length || workerLatchHeld(queue.home)) return undefined;
	const logs = join(queue.home, 'workers');
	mkdirSync(logs, { recursive: true });
	const log = join(logs, `worker-${new Date().toISOString().replace(/[:.]/g, '-')}.log`);
	const output = openSync(log, 'a');
	try {
		const child = spawn(process.execPath, [resolve(entry), '--drain'], {
			detached: true,
			env: drainerEnvironment(),
			stdio: ['ignore', output, output]
		});
		child.unref();
		return `Shared check worker ${child.pid} runs the queue; log: ${log}`;
	} finally {
		closeSync(output);
	}
}

function workerLatchHeld(home: string): boolean {
	const latch = new Database(join(home, 'worker.sqlite'));
	try {
		latch.exec('PRAGMA busy_timeout=0');
		latch.exec('BEGIN IMMEDIATE');
		latch.exec('ROLLBACK');
		return false;
	} catch (error) {
		if (error instanceof Error && 'code' in error && error.code === 'SQLITE_BUSY') return true;
		throw error;
	} finally {
		latch.close();
	}
}
