// @harness-uid u_4rnjtzp6cn
import type { TrackerDispatchCandidate } from '../../repositories/projects-sessions/TrackerDispatchRepository.types';
import type { TrackerRunReceipt } from '../agents-providers/TrackerDispatcherService';
import type { TrackerDispatchQueue } from './trackerDispatchQueue';
import type { TrackerDispatchFailures } from './trackerDispatchFailures';
import type { TrackerDispatchLaneContext, TrackerDispatchWork } from './trackerDispatchLanes.types';

/** Start at most one launch, trying whatever hung an earlier tick only after everything else. */
export async function serveQueue(
	queue: TrackerDispatchQueue,
	work: TrackerDispatchWork,
	context: TrackerDispatchLaneContext
): Promise<boolean> {
	for (const hung of [false, true]) {
		const share = workWhere(work, context.failures, hung);
		if (await serveLanes(queue, share, context)) return true;
	}
	return false;
}

function workWhere(
	{ candidates, queued }: TrackerDispatchWork,
	failures: TrackerDispatchFailures,
	hung: boolean
): TrackerDispatchWork {
	return {
		candidates: candidates.filter(({ id }) => failures.isHung(id) === hung),
		queued: queued.filter(({ item_id }) => failures.isHung(item_id) === hung)
	};
}

async function serveLanes(
	queue: TrackerDispatchQueue,
	{ candidates, queued }: TrackerDispatchWork,
	{ failures, waits, signal }: TrackerDispatchLaneContext
) {
	const claim = (candidate: TrackerDispatchCandidate) =>
		failures.isolate({ id: candidate.id, token: candidate.auto ?? '', waits, signal }, () =>
			queue.claim(candidate, signal)
		);
	const retry = (run: TrackerRunReceipt) =>
		failures.isolate({ id: run.item_id, token: run.auto_token, waits, signal }, () =>
			queue.retry(run, signal)
		);
	const urgent = (candidate: TrackerDispatchCandidate) => candidate.priority === 'urgent';
	const automatic = candidates.filter((candidate) => !explicitCandidate(candidate));
	return (
		(await requestNext(candidates.filter(explicitCandidate), claim)) ||
		(await requestNext(automatic.filter(urgent), claim)) ||
		(await requestNext(queued, retry)) ||
		requestNext(
			automatic.filter((candidate) => !urgent(candidate)),
			claim
		)
	);
}

function explicitCandidate(candidate: TrackerDispatchCandidate) {
	return Boolean(
		candidate.auto && (!candidate.launch_source || candidate.launch_source === 'manual')
	);
}

async function requestNext<Candidate>(
	candidates: readonly Candidate[],
	claim: (candidate: Candidate) => Promise<boolean>
) {
	for (const candidate of candidates) {
		if (await claim(candidate)) return true;
	}
	return false;
}
