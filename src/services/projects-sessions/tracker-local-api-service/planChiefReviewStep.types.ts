// @harness-uid u_g7kdpz7bel
import type { ChiefReview } from '../../../repositories/projects-sessions/tracker-operation-repository/chiefReviewFields.types';
import type { ChiefReviewRequest } from './trackerChiefReview.types';

export type ReviewStep = ChiefReviewRequest & { review: ChiefReview; reviewer: 'chief' | 'daniel' };
