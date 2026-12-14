// @harness-uid u_bl6xl2h4a3
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';

/** What an alert check needs from an item that is still active: no notes, no derived fields. */
export type WatchdogItemState = Pick<TrackerItem, 'status' | 'blocked_reason'>;

export interface StoredState {
	status: TrackerItem['status'];
	blocked_reason: string | null;
	deleted: number;
}
