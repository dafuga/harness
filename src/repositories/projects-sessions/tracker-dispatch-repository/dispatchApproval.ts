// @harness-uid u_ksy76trvsj
import { createHash } from 'node:crypto';
import { pinnedDesignSource } from '../../../utils/projects-sessions/trackerDeliveryReview';
import { trackerPlanning } from '../../../utils/projects-sessions/trackerPlanning';
import type { TrackerDispatchRow } from '../TrackerDispatchRepository.types';

/** Bind Daniel's decision to the current prototype, independently of stage promotions. */
export function approvedDispatchDesign(row: TrackerDispatchRow, clocks: Record<string, string>) {
	if (!row.resolved || row.needs_daniel || row.chief_review || row.answer !== 'Approve')
		return false;
	if (row.answered_by !== 'Daniel' && row.answered_by !== 'Daniel via Hub') return false;
	const stage = row.planning_artifact_design ? 'design' : 'detail';
	const key = `planning_artifact_${stage}` as const;
	const raw = row[key];
	if (!raw || !row.answered_at || !clocks.answer || !clocks.question || !clocks[key]) return false;
	if (clocks.answer < clocks.question || clocks.question < clocks[key]) return false;
	const artifact = trackerPlanning(row).artifacts[stage];
	if (!artifact?.links?.some(({ url }) => pinnedDesignSource(url))) return false;
	const version = createHash('sha256').update(raw).digest('hex').slice(0, 12);
	return row.question === `Review the design (${version})?`;
}
