// @harness-uid u_sbz3zzk4fx
import { hostname } from 'node:os';
import { unpinCandidate } from './checkGit';
import type { CheckQueue } from './checkQueue';
import type { CheckRequest, CheckResult, CheckWorkerDependencies } from './sharedCheck.types';

export async function reportCompleted(
	queue: CheckQueue,
	deps: Pick<CheckWorkerDependencies, 'note' | 'recordReceipt'>
): Promise<void> {
	for (const { request, result } of queue.unreported()) {
		try {
			unpinCandidate(request);
		} catch {
			// A retained ref does not make an otherwise durable result disappear.
		}
		if (
			result.status === 'passed' &&
			(result.mode === 'focused' || result.mode === 'release') &&
			result.base &&
			result.tree &&
			result.checks.length > 0
		) {
			await deps.recordReceipt?.(request, result).catch(() => {});
		}
		try {
			if (request.item) await deps.note(request.item, trackerResult(request, result));
			queue.reported(request.id);
		} catch {
			console.error(`Tracker delivery pending for check request ${request.id}.`);
		}
	}
}

function trackerResult(request: CheckRequest, result: CheckResult): string {
	const { status, mode, base, tree, batch, elapsedMs, checks, detail } = result;
	const executed = checks.filter(({ source }) => source === 'executed').length;
	const reused = checks.length - executed;
	const selection = checks.map(({ id }) => id).join(', ');
	const ci = checks.find(({ source }) => source === 'github-ci')?.log;
	return [
		`Shared check ${status} on ${result.workerHost ?? hostname()} for ${request.commit} (request ${request.id}).`,
		mode ? `Mode ${mode}.` : '',
		tree ? `Tree ${tree} against base ${base}.` : '',
		status === 'cancelled'
			? ''
			: `Batch ${batch.map((commit) => commit.slice(0, 12)).join(', ')}. Elapsed ${elapsedMs} ms. ${executed} executed, ${reused} reused.`,
		selection ? `Checks: ${selection.slice(0, 700)}.` : '',
		ci ? `GitHub CI: ${ci}.` : '',
		detail ?? ''
	]
		.filter(Boolean)
		.join(' ');
}
