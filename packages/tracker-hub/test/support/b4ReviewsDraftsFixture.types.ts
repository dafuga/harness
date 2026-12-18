import type {
	JobOwnerMode,
	TrackerJobName
} from '../../src/lib/projects-sessions/reviews-drafts/jobFence.types';

export interface CapturedSinkDelivery {
	draftId: string;
	revision: number;
	attempt: string;
	bytes: Uint8Array;
	text: string;
	sha256: string;
}

export type MockSinkOutcome = 'online' | 'outage' | 'lost-ack';

export interface B4FixtureOptions {
	mock: true;
	startAt?: number;
	initialOwners?: Partial<Record<TrackerJobName, JobOwnerMode>>;
}
