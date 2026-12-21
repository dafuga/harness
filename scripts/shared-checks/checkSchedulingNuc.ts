import { createHash } from 'node:crypto';
import type { CheckOutcome } from './checkExecution.types';
import type { CandidateTree, CheckObservation, CheckPlan, CheckResult } from './sharedCheck.types';

export function digest(value: unknown): string {
	return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function candidateOutcome(candidate: CandidateTree, plan: CheckPlan, started: number) {
	return (
		status: CheckOutcome['status'],
		checks: CheckObservation[],
		detail = plan.reason,
		failureKind?: CheckResult['failureKind']
	): CheckOutcome => ({
		status,
		mode: plan.mode,
		...(plan.parts && { parts: plan.parts }),
		base: candidate.base,
		testedCommit: candidate.commit,
		workerRssBytes: process.memoryUsage().rss,
		tree: candidate.tree,
		checks,
		detail,
		...(failureKind ? { failureKind } : {}),
		elapsedMs: Math.round(performance.now() - started)
	});
}

export function validNucJob(args: string[]): boolean {
	return (
		args.length === 5 &&
		args.slice(0, 3).every((id) => /^[0-9a-f]{40}$/.test(id)) &&
		/^[a-f0-9-]{36}$/.test(args[3]) &&
		/^[a-f0-9]{64}$/.test(args[4])
	);
}

export function expiredNucMessage(raw: string): string | undefined {
	const { base, commit, tree, nonce, signature, owner, expires } = JSON.parse(raw);
	const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
	if (
		!Number.isSafeInteger(expires) ||
		expires >= Date.now() ||
		!uuid.test(owner) ||
		!uuid.test(nonce)
	)
		return undefined;
	const args = [base, commit, tree, nonce, signature];
	if (!args.every((v) => typeof v === 'string') || !validNucJob(args)) return undefined;
	return JSON.stringify({ base, commit, tree, nonce, signature, owner, expires }) + '\n';
}
