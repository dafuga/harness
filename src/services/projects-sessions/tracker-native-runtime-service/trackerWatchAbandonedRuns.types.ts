// @harness-uid u_bl6xl2h4a3
import type { TrackerItemRow } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';

export type AbandonedItemRow = TrackerItemRow & {
	status: string;
	blocked_reason: string | null;
	blocked_recheck_at: string | null;
	chief_review: string | null;
};
