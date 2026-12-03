// @harness-uid u_c5mwmd6z6z
import { trackerReviewer } from '../../../utils/projects-sessions/trackerReviewer';
import type { TrackerOperation } from '../TrackerOperationRepository.types';
import type { ChiefReview, CurrentChiefReview } from './chiefReviewFields.types';

/**
 * Chief of Staff never reviews their own block edit. It is not queued back to them, it leaves a
 * session's waiting question in place, and it ends the privacy of an earlier answer.
 */
export function chiefOwnBlockFields(
	operation: TrackerOperation,
	current: CurrentChiefReview | undefined,
	reviewed: TrackerOperation['fields']
): TrackerOperation['fields'] {
	if (!isOwnBlockEdit(operation)) return reviewed;
	const queued = readQueued(reviewed.chief_review);
	// A block held overnight for Daniel stays held; only a review queued to Chief of Staff is undone.
	if (queued?.mode === 'approved') return reviewed;
	const waiting = readQueued(current?.chief_review);
	const published: Record<string, unknown> = {
		...(queued ? operation.fields : reviewed),
		chief_answer: null
	};
	if (waiting?.mode === 'review' && waiting.fields.needs_daniel) delete published.chief_review;
	else published.chief_review = null;
	return published;
}

function isOwnBlockEdit({ actor, fields }: TrackerOperation): boolean {
	return (
		typeof fields.blocked_reason === 'string' &&
		!('chief_review' in fields) &&
		Number(fields.needs_daniel) !== 1 &&
		trackerReviewer(actor) === 'chief'
	);
}

function readQueued(value: unknown): ChiefReview | null {
	return typeof value === 'string' ? (JSON.parse(value) as ChiefReview) : null;
}
