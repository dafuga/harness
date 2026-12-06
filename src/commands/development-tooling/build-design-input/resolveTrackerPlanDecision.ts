// @harness-uid u_5o4fw4qyxo
import { z } from 'zod';
import { deliveryReviewKind } from '../../../utils/projects-sessions/trackerDeliveryReview';
import type {
	PlanDecision,
	PlanHistoryState,
	PlanReviewHistoryEntry,
	PlanTrackerReader,
	PlanTrackerRecord
} from './resolveTrackerPlanDecision.types';

const trackerFlag = z.union([z.boolean(), z.number()]).nullish();
const chiefReviewObject = z.object({
	mode: z.string().nullish(),
	fields: z.object({ question: z.string().nullish() }).nullish()
});
const historyEntry = z.object({
	question: z.string().nullish(),
	answer: z.string().nullish(),
	answered_by: z.string().nullish(),
	resolved: trackerFlag,
	needs_daniel: trackerFlag,
	chief_review: z.union([z.string(), chiefReviewObject]).nullish(),
	chief_answer: z.string().nullish()
});
const trackerRecord = z.object({
	id: z.string(),
	resolved: z.boolean().optional(),
	needs_daniel: z.boolean().optional(),
	answered_by: z.string().nullish(),
	answer: z.string().nullish(),
	question: z.string().nullish(),
	project: z.string().nullish(),
	history: z.array(historyEntry).optional()
});

/** The pilot pages, the only ones whose plan Chief of Staff may approve for Daniel. */
const pilotPages = new Set([
	'Reminders',
	'WorkDialog',
	'Tasks',
	'HubRemindersPage',
	'HubWorkDialog',
	'HubTasksPage'
]);
const pilotAnswer = 'approved for Daniel (pilot rule)';

function rule(answeredBy: string, answer: string, page: string): PlanDecision['rule'] | null {
	const daniel = answeredBy === 'Daniel' || answeredBy === 'Daniel via Hub';
	if (daniel && answer === 'Approve') return 'daniel';
	const chief = answeredBy === 'Chief of Staff';
	if (chief && answer === pilotAnswer && pilotPages.has(page)) return 'pilot';
	return null;
}

function toFlag(value: boolean | number | null | undefined): boolean | undefined {
	if (typeof value === 'boolean') return value;
	if (typeof value === 'number') return value !== 0;
	return undefined;
}

function decodeJson(raw: unknown): unknown {
	if (typeof raw !== 'string') return raw;
	try {
		return JSON.parse(raw);
	} catch {
		return null;
	}
}

function parseChiefReview(
	raw: PlanReviewHistoryEntry['chief_review']
): { kind: 'review' | 'approved'; question: string | null } | { kind: 'clear' } | undefined {
	if (raw === undefined) return undefined;
	if (raw === null) return { kind: 'clear' };
	const result = chiefReviewObject.safeParse(decodeJson(raw));
	if (!result.success) return { kind: 'clear' };
	const { mode, fields } = result.data;
	const question = typeof fields?.question === 'string' ? fields.question : null;
	if (mode === 'review' && question) return { kind: 'review', question };
	return mode === 'approved' ? { kind: 'approved', question } : { kind: 'clear' };
}

function directDecision(
	record: PlanTrackerRecord,
	question: string,
	page: string
): PlanDecision | null {
	if (record.resolved !== true || record.needs_daniel !== false) return null;
	if (record.question !== question || !record.answered_by || !record.answer) return null;
	const by = rule(record.answered_by, record.answer, page);
	return by ? { item: record.id, question, answeredBy: record.answered_by, rule: by } : null;
}

function consumePendingTarget(state: PlanHistoryState, entry: PlanReviewHistoryEntry) {
	const privateChief = typeof entry.chief_answer === 'string' && entry.chief_answer.length > 0;
	const target = privateChief ? state.draft : (state.published ?? state.draft);
	if (privateChief) state.draft = null;
	else if (state.published !== null) state.published = null;
	else state.draft = null;
	if (entry.chief_review === null) state.draft = null;
	return target;
}

function applyResolution(
	state: PlanHistoryState,
	entry: PlanReviewHistoryEntry,
	question: string,
	page: string
) {
	if (consumePendingTarget(state, entry) !== question) return;
	const by = entry.answered_by && entry.answer ? rule(entry.answered_by, entry.answer, page) : null;
	state.approved = by ? { answeredBy: entry.answered_by!, rule: by } : null;
}

function applyDraft(
	state: PlanHistoryState,
	entry: PlanReviewHistoryEntry,
	review: { kind: 'review' | 'approved'; question: string | null }
) {
	if (review.kind === 'review') state.draft = review.question;
	else if (deliveryReviewKind(review.question)) state.draft = review.question;
	if (toFlag(entry.needs_daniel) === false && !toFlag(entry.resolved)) state.published = null;
}

function applyRelease(state: PlanHistoryState, entry: PlanReviewHistoryEntry) {
	const fallback = typeof entry.question === 'string' ? entry.question : null;
	if (entry.chief_review === null) {
		state.published = deliveryReviewKind(fallback) ? fallback : (state.draft ?? fallback);
		state.draft = null;
	} else {
		state.published = fallback;
	}
}

function stepHistory(
	state: PlanHistoryState,
	entry: PlanReviewHistoryEntry,
	question: string,
	page: string
) {
	const review = parseChiefReview(entry.chief_review);
	const needsDaniel = toFlag(entry.needs_daniel);
	const resolved = toFlag(entry.resolved);
	if (review && review.kind !== 'clear') {
		applyDraft(state, entry, review);
	} else if (needsDaniel === true && !resolved) {
		applyRelease(state, entry);
	} else if (resolved === true) {
		applyResolution(state, entry, question, page);
	} else {
		if (review?.kind === 'clear') state.draft = null;
		if (needsDaniel === false) state.published = null;
	}
}

function historyDecision(
	history: readonly PlanReviewHistoryEntry[],
	item: string,
	question: string,
	page: string
): PlanDecision | null {
	const state: PlanHistoryState = { draft: null, published: null, approved: null };
	for (const entry of history) stepHistory(state, entry, question, page);
	return state.approved ? { item, question, ...state.approved } : null;
}

/**
 * Normalize a trusted `tracker show` result (and optional tracker op history) for a plan review.
 * Approved when the ask is resolved on the pinned question, or when tracker history shows Daniel
 * (or Chief of Staff, by the pilot rule on a pilot page) approved while this plan hash was the
 * item's pending review, even if Chief of Staff reworded the question on release or a later rerun
 * re-opened the item. Anything else returns null.
 */
export async function resolveTrackerPlanDecision(
	item: string,
	question: string,
	page: string,
	readTrackerItem: PlanTrackerReader
): Promise<PlanDecision | null> {
	if (deliveryReviewKind(question) !== 'plan') return null;
	const parsed = trackerRecord.safeParse(await readTrackerItem(item));
	if (!parsed.success || parsed.data.id !== item) return null;
	const record = parsed.data;
	if (record.project && record.project !== 'harness') return null;
	const direct = directDecision(record, question, page);
	if (direct) return direct;
	return record.history?.length ? historyDecision(record.history, item, question, page) : null;
}
