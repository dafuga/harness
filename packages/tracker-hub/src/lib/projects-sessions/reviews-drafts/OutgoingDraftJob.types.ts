import type { TrackerHubStore } from '../../../models/projects-sessions/TrackerHub.types';
import type { TrackerJobFence } from './jobFence.types';
import type { OutgoingDraftSink } from './outgoingDraft.types';

export interface OutgoingDraftJobDeps {
	sql: SqlStorage;
	store: TrackerHubStore;
	fence: TrackerJobFence;
	sink?: OutgoingDraftSink;
	now?: () => number;
	holder?: string;
	owner?: 'worker' | 'mac';
}

export interface SendDraftOptions {
	expectedSha256?: string;
	expectedBytes?: Uint8Array;
}

export interface DraftFenceContext {
	fence: TrackerJobFence;
	store: TrackerHubStore;
	holder: string;
	owner: 'worker' | 'mac';
	now: () => number;
}
