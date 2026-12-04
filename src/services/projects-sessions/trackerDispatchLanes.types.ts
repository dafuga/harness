// @harness-uid u_4rnjtzp6cn
import type { TrackerDispatchCandidate } from '../../repositories/projects-sessions/TrackerDispatchRepository.types';
import type { TrackerRunReceipt } from '../agents-providers/TrackerDispatcherService';
import type { TrackerDispatchFailures } from './trackerDispatchFailures';
import type { TrackerDispatchAttempt } from './trackerDispatchFailures.types';

export interface TrackerDispatchWork {
	candidates: TrackerDispatchCandidate[];
	queued: TrackerRunReceipt[];
}

export type TrackerDispatchLaneContext = Pick<TrackerDispatchAttempt, 'waits' | 'signal'> & {
	failures: TrackerDispatchFailures;
};
