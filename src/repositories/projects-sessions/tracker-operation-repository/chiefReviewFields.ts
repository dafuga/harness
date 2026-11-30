// @harness-uid u_c5mwmd6z6z
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import { isTrackerBlockedOnDaniel } from '../../../utils/projects-sessions/isTrackerBlockedOnDaniel';
import {
	isTrackerPlumbingAsk,
	trackerReviewer
} from '../../../utils/projects-sessions/trackerReviewer';
import { cosSendWindowStart } from '../../../utils/projects-sessions/trackerCosSendWindow';
import type { TrackerOperation } from '../TrackerOperationRepository.types';
import { hasPublishedAsk } from './hasPublishedAsk';
import { closedReviewFields } from './closedChiefReviewFields';
import { heldReviewFields, privateAskFields } from './heldChiefReviewFields';
import type { ChiefReview, ChiefReviewAsk, ChiefReviewContext } from './chiefReviewFields.types';

/** Keep an ask's contents out of every public item field until the reviewer releases it. */
export function chiefReviewFields(
	operation: TrackerOperation,
	context: ChiefReviewContext = {}
): TrackerOperation['fields'] {
	const { fields } = operation;
	const { current } = context;
	if (Object.hasOwn(fields, 'chief_review')) return fields;
	// Stamp a resolution even when the earlier ask has not arrived from its replica yet.
	if (isDanielResolution(operation)) return { ...fields, chief_review: null, chief_answer: null };
	const ask = readAsk(fields);
	if (!ask.flag && !ask.blocker) return closedReviewFields(fields, current);
	const restated = restatedFields(fields, ask, current);
	if (restated) return restated;
	return reviewedAskFields(operation, ask, context);
}

function isDanielResolution({ actor, fields }: TrackerOperation): boolean {
	return (
		fields.resolved === 1 &&
		fields.needs_daniel === 0 &&
		typeof fields.answered_at === 'string' &&
		trackerReviewer(actor) === 'daniel'
	);
}

/** Publish what a reviewer raised in the daytime; hold everything else. */
function reviewedAskFields(
	operation: TrackerOperation,
	ask: ChiefReviewAsk,
	{ current, migrate = false }: ChiefReviewContext
): TrackerOperation['fields'] {
	const { fields, actor, hlc } = operation;
	const chiefOnly = isTrackerPlumbingAsk(actor, ask.text, String(fields.title));
	const approved = !migrate && !chiefOnly && trackerReviewer(actor) !== null;
	if (approved && cosSendWindowStart(trackerClockMilliseconds(hlc)) !== null)
		return {
			...fields,
			chief_review: null,
			...(ask.flag && clearedPrivateAnswer(current?.chief_answer))
		};
	return heldReviewFields(operation, ask, {
		current,
		mode: reviewMode(chiefOnly, approved),
		keepPublished: !migrate && hasPublishedAsk(current)
	});
}

/**
 * A published flag repeated word for word is not a new ask. Restoring it, as unignore does,
 * passes unchanged; a session saying it again writes nothing over what Daniel already has.
 */
function restatedFields(
	fields: TrackerOperation['fields'],
	ask: ChiefReviewAsk,
	current: ChiefReviewContext['current']
): TrackerOperation['fields'] | undefined {
	if (!current || !hasPublishedAsk(current) || ask.blocker) return undefined;
	const sent = privateAskFields.filter((key) => key in fields);
	if (!sent.length) return fields;
	const published = current as unknown as Record<string, unknown>;
	if (sent.some((key) => (fields[key as never] ?? null) !== (published[key] ?? null)))
		return undefined;
	const repeated = new Set([...sent, 'needs_daniel', 'resolved', 'answer_option']);
	return Object.fromEntries(Object.entries(fields).filter(([key]) => !repeated.has(key)));
}

/** A released ask must not show the private answer an earlier review left behind. */
function clearedPrivateAnswer(answeredBy: string | null | undefined) {
	return {
		chief_answer: null,
		...(answeredBy && { answer: null, answered_at: null, answered_by: null })
	};
}

function readAsk(fields: TrackerOperation['fields']) {
	const reason = typeof fields.blocked_reason === 'string' ? fields.blocked_reason : null;
	const question = typeof fields.question === 'string' ? fields.question : null;
	return {
		blocker: reason !== null && isTrackerBlockedOnDaniel(reason),
		flag: Number(fields.needs_daniel) === 1 && Number(fields.resolved) !== 1,
		text: question ?? reason ?? ''
	};
}

function reviewMode(chiefOnly: boolean, approved: boolean): ChiefReview['mode'] {
	if (chiefOnly) return 'chief-only';
	return approved ? 'approved' : 'review';
}

export function readChiefReview(value: string | null | undefined): ChiefReview | null {
	return value ? (JSON.parse(value) as ChiefReview) : null;
}
