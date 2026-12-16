// @harness-uid u_sbz3zzk4fx
import { randomUUID } from 'node:crypto';
import { setInterval, clearInterval } from 'node:timers';
import { setTimeout as delay } from 'node:timers/promises';
import { trustedCheckRemote } from './checkCache';
import { checkGit, checkMain, combineCandidates } from './checkGit';
import { withSharedCheckLease } from './checkLease';
import { checkPlan } from './checkPlanning';
import { markChecking } from './checkProgressAlert';
import { runNuc } from './checkPrimaryDispatch';
import { nucSelection, nucKey, nucReceipt, candidateOutcome } from './checkScheduling';
import { Database } from 'bun:sqlite';
import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, isAbsolute, join, resolve } from 'node:path';
import type { CheckQueue } from './checkQueue';
import { reportCompleted, workCheckQueue } from './checkWorker';
import type { CheckWorkerDependencies, CheckRequest, CheckObservation } from './sharedCheck.types';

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

// The elected drainer keeps the latch until both tasks settle, including cancellation.
export async function alongsideNuc(
	queue: CheckQueue,
	primary: CheckRequest,
	deps: CheckWorkerDependencies,
	local: () => Promise<void>
) {
	const done = new AbortController();
	const active = local();
	const peer = offerNuc(queue, primary, deps.signal, { done: done.signal, active })
		.then(() => reportCompleted(queue, deps))
		.catch(() => {
			// Cancellation, lost ownership or unavailable transport leave the request pending.
		});
	try {
		await active;
	} finally {
		done.abort();
		await peer;
	}
}

async function offerNuc(
	queue: CheckQueue,
	primary: CheckRequest,
	signal: AbortSignal,
	{ done, active }: { done: AbortSignal; active: Promise<void> }
) {
	const { repo } = primary;
	if (!trustedCheckRemote(repo)) return;
	const seen = new Set([primary.commit]);
	while (!signal.aborted && !done.aborted) {
		const eligible = queue
			.pending()
			.filter(
				(request) =>
					request.repo === repo &&
					request.exact &&
					!request.release &&
					!request.base &&
					!seen.has(request.commit)
			);
		const next = eligible[0];
		if (!next) {
			await delay(2000, undefined, { signal: AbortSignal.any([signal, done]) });
			continue;
		}
		seen.add(next.commit);
		const batch = eligible.filter((request) => request.commit === next.commit);
		if (await dispatchNuc(queue, primary, batch, { signal, active })) return;
	}
}

async function prepareNuc(primary: CheckRequest, batch: CheckRequest[]) {
	const started = performance.now();
	const { repo, commit } = batch[0];
	const base = checkMain(repo);
	if (checkGit(repo, ['merge-base', base, commit]) !== base) return undefined;
	const candidate = combineCandidates(base, batch);
	if (candidate.tree === checkGit(repo, ['rev-parse', primary.commit + '^{tree}']))
		return undefined;
	const plan = await checkPlan(candidate, false);
	const selected = nucSelection(plan);
	if (!selected) return undefined;
	const linux: CheckObservation[] = selected.checks.map((check) => ({
		id: check.id,
		key: nucKey(check),
		source: 'executed'
	}));
	const nonce = randomUUID();
	const expected = nucReceipt(candidate, plan, nonce);
	const signature = nucReceipt(candidate, plan, 'plan');
	const detail =
		'Executed on dcnuc3: ' + linux.map((c) => c.id).join(', ') + '. Receipt ' + expected;
	return { started, candidate, plan, selected, linux, nonce, expected, signature, detail };
}

async function dispatchNuc(
	queue: CheckQueue,
	primary: CheckRequest,
	batch: CheckRequest[],
	{ signal, active }: { signal: AbortSignal; active: Promise<void> }
) {
	const work = await prepareNuc(primary, batch);
	if (!work) return false;
	const { started, candidate, plan, selected, linux, nonce, expected, signature } = work;
	const { repo, commit, base } = candidate;
	const cancelled = new AbortController();
	const inspect = () => {
		if (queue.interrupted(batch)) cancelled.abort();
	};
	const watch = setInterval(inspect, 250);
	const finish = markChecking(queue.home, batch);
	try {
		inspect();
		const bounded = AbortSignal.any([signal, cancelled.signal, AbortSignal.timeout(960_000)]);
		const claim = setTimeout(() => cancelled.abort(), 15_000);
		const proof = await withSharedCheckLease(
			candidate,
			'origin',
			bounded,
			async (lease, owner) => {
				clearTimeout(claim);
				lease.throwIfAborted();
				const job = { ...candidate, signature, owner, expected };
				const receipt = await runNuc(queue.home, job, nonce, lease);
				if (receipt !== expected) return undefined;
				if (selected === plan) return linux;
				await active;
				lease.throwIfAborted();
				const { completeNucPlan } = await import('./checkExecution');
				return completeNucPlan({ queue, candidate, plan }, linux, lease);
			},
			true
		).finally(() => clearTimeout(claim));
		if (!proof || bounded.aborted || checkMain(repo) !== base) return true;
		bounded.throwIfAborted();
		const matching = queue
			.pending()
			.filter((r) => r.repo === repo && r.commit === commit && r.exact && !r.base && !r.release);
		if (queue.interrupted(batch)) return true;
		const result = {
			...candidateOutcome(candidate, plan, started)('passed', proof, work.detail),
			batch: matching.map((r) => r.commit)
		};
		queue.finish(new Map(matching.map((r) => [r.id, result])), matching);
		return true;
	} finally {
		clearInterval(watch);
		finish();
	}
}
