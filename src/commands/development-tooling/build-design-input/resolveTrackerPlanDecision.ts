// @harness-uid u_5o4fw4qyxo
import { z } from 'zod';
import { deliveryReviewKind } from '../../../utils/projects-sessions/trackerDeliveryReview';
import type { PlanDecision, PlanTrackerReader } from './resolveTrackerPlanDecision.types';

const trackerRecord = z.object({
	id: z.string(),
	resolved: z.literal(true),
	needs_daniel: z.literal(false),
	answered_by: z.string(),
	answer: z.string(),
	question: z.string(),
	project: z.string().nullish()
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

function rule(record: z.infer<typeof trackerRecord>, page: string): PlanDecision['rule'] | null {
	const daniel = record.answered_by === 'Daniel' || record.answered_by === 'Daniel via Hub';
	if (daniel && record.answer === 'Approve') return 'daniel';
	const chief = record.answered_by === 'Chief of Staff';
	if (chief && record.answer === pilotAnswer && pilotPages.has(page)) return 'pilot';
	return null;
}

/**
 * Normalize a trusted `tracker show` result for a plan review. Approved only when the ask is
 * resolved, still asks the pinned question, and Daniel approved it, or Chief of Staff did by
 * the pilot rule on a pilot page. Anything else returns null.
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
	if (record.question !== question) return null;
	const by = rule(record, page);
	return by ? { item, question, answeredBy: record.answered_by, rule: by } : null;
}
