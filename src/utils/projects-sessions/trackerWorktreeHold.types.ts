// @harness-uid u_5kqddsyad7
import type { TrackerItem } from '../../repositories/projects-sessions/TrackerItemReadRepository.types';

export type TrackerWorktreeItem = Pick<
	TrackerItem,
	'id' | 'status' | 'deleted' | 'notes' | 'notes_log' | 'question' | 'answer' | 'blocked_reason'
>;

export interface TrackerWorktreeAttempt {
	/** The attempt directory name. */
	token: string;
	run: {
		item_id: string;
		state: string;
		queued_at: number | null;
		started_at?: number | null;
		ended_at?: number | null;
	};
}
