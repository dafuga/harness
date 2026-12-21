// @harness-uid u_gvqtr5mdwv
import { renewalFailure } from './TrackerNodeTransportError';
import type { Grant } from './trackerJobsLease.types';

export const jobFenceTimeoutMs = 5_000;
export const refreshBudgetMs = 8_000;

/**
 * Keep healthy secondary jobs leased when an individual non-primary renewal fails transiently.
 * Failed or explicitly denied jobs are omitted so callers never retain an unrenewed grant.
 */
export function settleSecondaryGrants(
	jobs: readonly string[],
	settled: readonly PromiseSettledResult<Grant | undefined>[],
	signal: AbortSignal
): Grant[] {
	return settled.flatMap((entry, index) => {
		if (entry.status === 'fulfilled') return entry.value ? [entry.value] : [];
		if (!signal.aborted)
			console.error(
				'tracker: jobs refresh skipped',
				jobs[index],
				renewalFailure(entry.reason).reason
			);
		return [];
	});
}
