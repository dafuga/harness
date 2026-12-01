// @harness-uid u_g7kdpz7bel
import { isHeldBlockOnly } from '../../../repositories/projects-sessions/tracker-operation-repository/chiefReviewFields';
import type { ChiefReview } from '../../../repositories/projects-sessions/tracker-operation-repository/chiefReviewFields.types';
import { trackerItemError } from '../../../utils/projects-sessions/trackerItemError';
import type { ChiefReviewRequest } from './trackerChiefReview.types';

/**
 * Accepting a held block is a fixed answer that keeps it: nothing relaunches or reaches Daniel.
 * A waiting question needs a real answer, so one word never closes it.
 */
export function acceptHeldBlock<Step extends ChiefReviewRequest>(
	step: Step,
	itemStatus: string | null | undefined,
	review: ChiefReview
): Step {
	if (step.verb !== 'accept') return step;
	if (itemStatus !== 'blocked' || !isHeldBlockOnly(review))
		throw trackerItemError('only a block can be accepted: answer or release this ask', 409);
	return { ...step, verb: 'answer', body: { answer: 'Block accepted.', keep_blocked: true } };
}
