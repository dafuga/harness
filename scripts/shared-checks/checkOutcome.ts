// @harness-uid u_sbz3zzk4fx
import { checkKey, type SharedCheckCache } from './checkCache';
import type { CheckExecutionOptions, CheckOutcome, OutcomeFinish } from './checkExecution.types';
import { allowsWorkerPlan } from './checkScheduling';
import type { CandidateTree, CheckObservation, CheckPlan } from './sharedCheck.types';

export function candidateOutcome(candidate: CandidateTree, plan: CheckPlan, started: number) {
	return (
		status: CheckOutcome['status'],
		checks: CheckObservation[],
		detail = plan.reason
	): CheckOutcome => ({
		status,
		mode: plan.mode,
		base: candidate.base,
		testedCommit: candidate.commit,
		workerRssBytes: process.memoryUsage().rss,
		tree: candidate.tree,
		checks,
		detail,
		elapsedMs: Math.round(performance.now() - started)
	});
}

export function earlyOutcome(
	{
		plan,
		satisfied,
		cache
	}: {
		plan: CheckPlan;
		satisfied: ReadonlyMap<string, CheckObservation>;
		cache: SharedCheckCache;
	},
	options: CheckExecutionOptions,
	finish: OutcomeFinish
): CheckOutcome | undefined {
	if (
		(plan.mode === 'focused' || plan.mode === 'release') &&
		cache.hasCandidateReceipt(plan.mode)
	) {
		return finish(
			'passed',
			plan.checks.map((check) => ({
				id: check.id,
				key: checkKey(check),
				source: 'shared-cache' as const
			}))
		);
	}
	if (plan.mode === 'unknown')
		return finish(
			'blocked',
			[...satisfied.values()],
			`${plan.reason} Include this candidate in the combined release check.`
		);
	if (allowsWorkerPlan(plan, satisfied, options.primaryWorker)) return undefined;
	return {
		...finish(
			'blocked',
			[...satisfied.values()],
			'This batch needs automated E2E or a full check. Submit the exact candidates on harbor-mbp-2.'
		),
		requiredHost: 'harbor-mbp-2'
	};
}
