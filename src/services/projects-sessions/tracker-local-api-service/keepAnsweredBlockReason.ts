// @harness-uid u_g7kdpz7bel
import type { ChiefReview } from '../../../repositories/projects-sessions/tracker-operation-repository/chiefReviewFields.types';

/**
 * While a block is under review its reason lives only in the review record. A Chief of Staff
 * answer that leaves the item blocked writes it back before that record closes.
 */
export function keepAnsweredBlockReason<Fields extends object>(
	fields: Fields,
	itemStatus: string | null | undefined,
	review: ChiefReview
): Fields & { blocked_reason?: string } {
	const reason = review.fields.blocked_reason;
	const status = (fields as { status?: unknown }).status ?? 'blocked';
	const stays = itemStatus === 'blocked' && status === 'blocked';
	if (!stays || typeof reason !== 'string') return fields;
	return { ...fields, blocked_reason: reason };
}
