// @harness-uid u_bl6xl2h4a3
import type { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerListedRun } from '../../../repositories/projects-sessions/TrackerRunReadRepository.types';

export interface PendingTrackerAnswer {
	id: string;
	answeredAt: string;
	generation: string;
	choice: string | null;
	privateReview: number;
	keepBlocked: number | null;
	/** Mirrors the finished-session closer's retained-pane condition for this item. */
	retainedPane: number | null;
}

export interface TrackerAnswerAttempt {
	answer: PendingTrackerAnswer;
	run: TrackerListedRun;
	at: number;
	answeredAt: number;
}

export interface TrackerAnswerDeliveryInput {
	runs: TrackerRunReadRepository;
	attempt: TrackerAnswerAttempt;
	signal: AbortSignal;
}
