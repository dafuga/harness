// @harness-uid u_sbz3zzk4fx
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ExpectedCliError } from '../../src/core/errors';
import { checkCommit, checkRepository, pinCandidate, unpinCandidate } from './checkGit';
import { CheckQueue, sharedCheckHome } from './checkQueue';
import { workCheckQueue } from './checkWorker';
import { boundCheckPlan } from './boundCheckPlan';
import type { CheckRequest, CheckResult, CheckWorkerDependencies } from './sharedCheck.types';

export function queueCheckRequest(
	queue: CheckQueue,
	request: CheckRequest,
	supersede?: string
): string {
	pinCandidate(request);
	let id: string;
	try {
		id = queue.add(request, supersede);
	} catch (error) {
		unpinCandidate(request);
		throw error;
	}
	if (id !== request.id) unpinCandidate(request);
	return id;
}

export async function waitForCheck(
	queue: CheckQueue,
	note: CheckWorkerDependencies['note'],
	signal: AbortSignal,
	id?: string
): Promise<CheckResult | undefined> {
	const { executeCandidate } = await import('./checkExecution');
	while (!signal.aborted) {
		await workCheckQueue(queue, {
			run: (candidate, release, activeSignal) =>
				executeCandidate(queue, candidate, release, activeSignal),
			note,
			signal
		});
		const result = id && queue.result(id);
		if (result) return result;
		await Bun.sleep(500);
	}
}

export async function runBoundLandingCheck(
	cwd: string,
	item: string,
	head: string,
	signal: AbortSignal
): Promise<string> {
	const queue = new CheckQueue(sharedCheckHome);
	try {
		const request: CheckRequest = {
			id: randomUUID(),
			repo: checkRepository(cwd),
			commit: checkCommit(cwd, head),
			item,
			release: false,
			exact: true,
			priority: 'normal'
		};
		const id = queueCheckRequest(queue, request);
		const result = await waitForCheck(queue, trackerNote, signal, id);
		if (result?.status !== 'passed')
			throw new ExpectedCliError(result?.detail ?? 'Bound shared check did not pass');
		const required = boundCheckPlan({
			...request,
			base: result.base ?? '',
			tree: result.tree ?? ''
		})?.checks;
		if (!required?.every(({ id }) => result.checks.some((check) => check.id === id)))
			throw new ExpectedCliError('Shared check receipt is missing required repository checks');
		return JSON.stringify({ schemaVersion: 1, ...result, commit: request.commit });
	} finally {
		queue.close();
	}
}

export async function trackerNote(item: string, text: string): Promise<void> {
	const local = join(homedir(), '.local', 'bin', 'tracker');
	const child = Bun.spawn([existsSync(local) ? local : 'tracker', 'note', item, text], {
		stdin: 'ignore',
		stdout: 'ignore',
		stderr: 'ignore'
	});
	const timeout = setTimeout(() => child.kill(), 10_000);
	try {
		if ((await child.exited) !== 0) throw new ExpectedCliError('Tracker note failed.');
	} finally {
		clearTimeout(timeout);
	}
}
