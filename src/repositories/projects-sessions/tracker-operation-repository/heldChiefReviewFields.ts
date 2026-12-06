// @harness-uid u_c5mwmd6z6z
import { isDeepStrictEqual } from 'node:util';
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import type { TrackerOperation } from '../TrackerOperationRepository.types';
import type { ChiefReview, ChiefReviewHold, ChiefReviewAsk } from './chiefReviewFields.types';

export const privateAskFields = [
	'question',
	'options',
	'confirm',
	'ask_command',
	'ask_host',
	'attachments',
	'attachment_docs',
	'next_step'
];

/**
 * Move an ask's contents into the private review record. A flag Daniel already has stays exactly
 * as it is until a reviewer releases its replacement.
 */
export function heldReviewFields(
	operation: TrackerOperation,
	ask: ChiefReviewAsk,
	hold: ChiefReviewHold
): TrackerOperation['fields'] {
	const { current, mode, keepPublished } = hold;
	const { visible, details } = splitAsk(operation.fields, ask);
	if (keepPublished) leaveUntouched(visible);
	const previous = current?.chief_review ? (JSON.parse(current.chief_review) as ChiefReview) : null;
	if (ask.flag && mode === 'review') clearSupersededCommand(previous, details);
	const review = mergeReview(previous, {
		at: trackerClockMilliseconds(operation.hlc),
		generation: operation.hlc,
		actor: operation.actor ?? null,
		mode,
		fields: details
	});
	const hidden = ask.flag && !keepPublished && { needs_daniel: 0 };
	return { ...visible, ...hidden, chief_review: JSON.stringify(review) };
}

function clearSupersededCommand(previous: ChiefReview | null, details: Record<string, unknown>) {
	if (!previous?.fields.ask_command || 'ask_command' in details) return;
	details.ask_command = null;
	details.ask_host = null;
}

function leaveUntouched(visible: TrackerOperation['fields']) {
	const published: Record<string, unknown> = visible;
	for (const key of [...privateAskFields, 'needs_daniel', 'resolved', 'answer_option'])
		delete published[key];
}

function splitAsk(fields: TrackerOperation['fields'], ask: ChiefReviewAsk) {
	const visible = { ...fields };
	const details: Record<string, unknown> = ask.flag ? { needs_daniel: 1, resolved: 0 } : {};
	for (const key of privateAskFields) {
		if (!holdsField(visible, ask, key)) continue;
		if (key in visible) details[key] = visible[key];
		visible[key] = null;
	}
	if (ask.blocker) {
		details.blocked_reason = visible.blocked_reason;
		visible.blocked_reason = null;
		delete visible['note+'];
	}
	return { visible, details };
}

function holdsField(fields: TrackerOperation['fields'], ask: ChiefReviewAsk, key: string) {
	if (key === 'ask_command' || key === 'ask_host') return key in fields;
	return ask.flag || fields[key] != null;
}

/**
 * One review per item. A later block or flag adds to the held ask, a Tracker message never
 * replaces a session's question, an identical repeat is not raised again, and the 30-minute
 * clock keeps running from the first unanswered version.
 */
function mergeReview(previous: ChiefReview | null, next: ChiefReview): ChiefReview {
	if (!previous || next.mode === 'approved' || previous.mode === 'approved') return next;
	const keepQuestion = previous.mode === 'review' && next.mode === 'chief-only';
	const fields = keepQuestion
		? { ...next.fields, ...present(previous.fields) }
		: { ...previous.fields, ...next.fields };
	const mode = keepQuestion ? 'review' : next.mode;
	if (mode === previous.mode && isDeepStrictEqual(fields, previous.fields)) return previous;
	return { ...next, at: previous.at, mode, fields };
}

function present(fields: Record<string, unknown>) {
	return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== null));
}
