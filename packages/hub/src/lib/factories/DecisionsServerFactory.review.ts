import { confirmReceipt } from '@dafuga01/factory-runtime/modules/confirmReceipt';
import type { TrackerHubOperation } from '../../../../tracker-hub/src/models/projects-sessions/TrackerHub.types';
import {
	trackerReviewer,
	isTrackerPlumbingAsk
} from '../../../../../src/utils/projects-sessions/trackerReviewer';
import { isTrackerBlockedOnDaniel } from '../../../../../src/utils/projects-sessions/isTrackerBlockedOnDaniel';
import type {
	ChiefReviewRecord,
	ItemRow,
	ReviewCandidate
} from '../../../../tracker-hub/src/lib/projects-sessions/reviews-drafts/reviewedAsksJob.types';
import { lisbonSendWindowStart } from '../../../../tracker-hub/src/lib/projects-sessions/reviews-drafts/lisbonSendWindow';
import type {
	DecisionInput,
	DecisionIntent,
	DecisionKey,
	DecisionPlan,
	DecisionReceipt,
	DecisionScope
} from './DecisionsServerFactory.types';

const confirmDecision = confirmReceipt({ outcomes: ['answer', 'publish'] });
const reminderDelay = 30 * 60_000;
const present = (v: unknown): v is string => typeof v === 'string' && Boolean(v.trim());

/** Validate the host's review job identity before reading the decision queue. */
export function canReadDecisions({ actor, authorizedScope }: DecisionScope): boolean {
	return [actor, authorizedScope].every((value) => present(value) && !value.includes('*'));
}

const sameScope = (a: DecisionScope, b: DecisionScope) =>
	a.actor === b.actor && a.authorizedScope === b.authorizedScope;

const validTime = (value: number) =>
	Number.isSafeInteger(value) && value >= 0 && Number.isFinite(new Date(value).getTime());

function inScope(input: DecisionInput) {
	const { question, chiefReview } = input;
	return (
		canReadDecisions(input) &&
		question &&
		sameScope(input, question) &&
		present(question.questionId) &&
		(!chiefReview ||
			(sameScope(input, chiefReview) && chiefReview.questionId === question.questionId))
	);
}

function checkQuestion(input: DecisionInput): DecisionPlan | null {
	const { question, chiefReview, correlationId } = input;
	if (!inScope(input)) return { error: 'OUT_OF_SCOPE' };
	if (
		!present(correlationId) ||
		correlationId !== question.correlationId ||
		(chiefReview && correlationId !== chiefReview.correlationId)
	)
		return { error: 'MISSING_CORRELATION_ID' };
	if (!present(question.text)) return { error: 'EMPTY_QUESTION' };
	return null;
}

export { planDecision as DecisionsServerFactory };

/** Ember Decisions steps 1–3. Only a trusted Chief verdict can select an action. */
function planDecision(input: DecisionInput): DecisionPlan {
	const { actor, authorizedScope, question, correlationId, now } = input;
	const error = checkQuestion(input);
	if (error) return error;
	if (!validTime(now) || !validTime(question.submittedAt) || question.submittedAt > now)
		return { held: 'CHIEF_OF_STAFF_AWAY', alertChief: false };

	const key = { actor, authorizedScope, questionId: question.questionId, correlationId };
	return triage(key, input);
}

function triage(key: DecisionKey, { question, chiefReview, now }: DecisionInput): DecisionPlan {
	if (!chiefReview) return { held: 'CHIEF_OF_STAFF_AWAY', alertChief: false };
	if (chiefReview.mode === 'answered' && present(chiefReview.answer)) return intent(key, 'answer');
	if (chiefReview.mode !== 'approved') {
		const alertChief =
			chiefReview.mode === 'away' &&
			chiefReview.alertedAt === undefined &&
			now - question.submittedAt >= reminderDelay;
		return { held: 'CHIEF_OF_STAFF_AWAY', alertChief };
	}
	if (chiefOnly(question.text, key.actor))
		return { held: 'CHIEF_OF_STAFF_AWAY', alertChief: false };
	if (lisbonSendWindowStart(now) === null) return { held: 'QUIET_HOURS', alertChief: false };
	return intent(key, 'publish');
}

function intent(key: DecisionKey, action: DecisionIntent['action']): DecisionPlan {
	const operationId = `review-${action}:${key.questionId}:${key.correlationId}`;
	return { typedIntent: { ...key, action, operationId } };
}

/** Step 4. Only the host adapter supplies a receipt. Never return private content. */
export function verifyDecisionReceipt(intent: DecisionIntent, receipt?: DecisionReceipt | null) {
	const result = confirmDecision(receipt, {
		parse: (value) =>
			value === receipt && receipt?.trusted === true && receipt.applied === true
				? receipt
				: undefined,
		match: (host) =>
			sameScope(intent, host) &&
			host.action === intent.action &&
			host.operationId === intent.operationId &&
			host.questionId === intent.questionId &&
			host.correlationId === intent.correlationId
				? intent.action
				: undefined
	});
	if (!result.confirmed) return { error: 'MISSING_HOST_RECEIPT' } as const;
	return { answered: result.outcome === 'answer', sentToDaniel: result.outcome === 'publish' };
}

// The reviewed-asks job owns the database and fence. Its records predate Ember:
// generation identifies the review, and older reviews omit the reviewer name.
const decisionFields = new Set(
	'needs_daniel resolved question options confirm attachments attachment_docs next_step blocked_reason'.split(
		' '
	)
);

export function decisionRecord(raw: unknown): Record<string, unknown> | null {
	try {
		const value: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
		return record(value) ? value : null;
	} catch {
		return null;
	}
}

function reviewTime(at: unknown) {
	if (typeof at === 'number' && validTime(at)) return new Date(at).toISOString();
	return typeof at === 'string' ? at : '';
}

function reviewMode(mode: unknown): mode is ChiefReviewRecord['mode'] {
	return mode === 'approved' || mode === 'review' || mode === 'chief-only';
}

export function parseChiefReview(raw: unknown): ChiefReviewRecord | null {
	const parsed = decisionRecord(raw);
	if (!parsed || !present(parsed.generation) || !record(parsed.fields)) return null;
	const { mode, actor, fields, at, generation } = parsed;
	if (!reviewMode(mode)) return null;
	if (actor != null && !present(actor)) return null;
	if (mode === 'approved' && !approvedFields(fields, actor)) return null;
	return { mode, generation, actor: actor ?? null, fields, at: reviewTime(at) };
}

function record(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === 'object' && !Array.isArray(value);
}

function chiefOnly(text: string, actor: string) {
	return isTrackerPlumbingAsk(actor, text, '') || /^for chief of staff\b/i.test(text.trim());
}

function approvedFields(fields: Record<string, unknown>, actor: string | null | undefined) {
	if (
		!Object.entries(fields).every(
			([key, value]) =>
				decisionFields.has(key) &&
				(value === null || typeof value === 'string' || typeof value === 'number')
		)
	)
		return false;
	if (actor && !trackerReviewer(actor)) return false;
	if ((fields.resolved ?? 0) !== 0) return false;
	const question = fields.question ?? fields.blocked_reason;
	if (!present(question)) return false;
	return fields.question != null ? fields.needs_daniel === 1 : isTrackerBlockedOnDaniel(question);
}

export function planReviewedAsk(
	scope: DecisionScope,
	{ itemId, review }: ReviewCandidate,
	now: number
) {
	if (review.mode !== 'approved') return null;
	const key = { ...scope, questionId: itemId, correlationId: review.generation };
	const text = review.fields.question ?? review.fields.blocked_reason;
	if (!present(text)) return null;
	const plan = planDecision({
		...key,
		now,
		question: { ...key, text, submittedAt: Date.parse(review.at) },
		chiefReview: { ...key, mode: review.mode }
	});
	return 'typedIntent' in plan ? plan.typedIntent : null;
}

/** The journal can accept an operation without winning the per-field clocks. */
export function verifyPublishedAsk(
	intent: DecisionIntent,
	operation: TrackerHubOperation,
	row: ItemRow,
	scope: DecisionScope
): boolean {
	const state = decisionRecord(row.state);
	const clocks = decisionRecord(row.clocks);
	if (!state || !clocks || operation.item_id !== row.id) return false;
	if (operation.op_id !== `review-publish:${row.id}:${intent.correlationId}`) return false;
	for (const [field, value] of Object.entries(operation.fields)) {
		if (clocks[field] !== operation.hlc || state[field] !== value) return false;
	}
	const receipt = verifyDecisionReceipt(intent, {
		...scope,
		questionId: row.id,
		correlationId: intent.correlationId,
		action: 'publish',
		operationId: operation.op_id,
		trusted: true,
		applied: true
	});
	return receipt.sentToDaniel === true;
}
