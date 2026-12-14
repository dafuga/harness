// @harness-uid u_shlebgkfvv
import { z } from 'zod';
import {
	deliveryReviewKind,
	isReviewScreenshot,
	reviewScreenshotMax
} from '../../../../../../src/utils/projects-sessions/trackerDeliveryReview';
import { sanitizeText } from '../project-overview/projectOverviewPrivacy';

const text = z
	.string()
	.max(2000)
	.transform((value) => sanitizeText(value));
const id = z.string().min(1).max(200);

export const chatId = z.string().uuid();

/**
 * Deterministic question identity: agentId + itemId + fingerprint of (since/askedAt, normalised question, options).
 * Distinguishes re-flagged items (new question text or new askedAt) while deduplicating the same open question across tabs.
 */
export function askIdentityKey(ask: {
	agentId: string;
	itemId: string;
	question: string;
	since?: string | null;
	options?: ReadonlyArray<{ label: string }>;
}): string {
	const normQ = ask.question.trim().replace(/\s+/g, ' ');
	const normOpts = (ask.options ?? [])
		.map((option) => option.label.trim().replace(/\s+/g, ' '))
		.join('\u001f');
	const basis = `${ask.since?.trim() ?? ''}\u001e${normQ}\u001e${normOpts}`;
	let h1 = 0x811c9dc5;
	let h2 = 0x9e3779b9;
	for (let i = 0; i < basis.length; i += 1) {
		const code = basis.charCodeAt(i);
		h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0;
		h2 = Math.imul(h2 ^ (code + i), 0x85ebca6b) >>> 0;
	}
	const fp = h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
	return `${ask.agentId}:${ask.itemId}:${fp}`;
}

/** `<computer>#<run>`: one exact Tracker run, never "whichever session is there now". */
export const homeRunId = z.string().regex(/^[^\s#]{1,100}#[1-9][0-9]{0,15}$/);

/**
 * One Home write: a note on an agent's item, an answer to its open ask, a message typed into
 * Chief of Staff's pane (item `cos`) or into the one live run it names, or a reminder tap.
 */
export const homeChatInput = z
	.object({
		id: chatId,
		agentId: id,
		itemId: id,
		kind: z.enum(['note', 'answer', 'message', 'reminder-done', 'reminder-snooze']),
		question: text.nullable(),
		text: text.refine((value) => value.trim().length > 0),
		option: z.number().int().min(1).max(4).optional(),
		confirmed: z.literal(true).optional(),
		reviewScreenshot: z.string().max(reviewScreenshotMax).refine(isReviewScreenshot).optional(),
		runId: homeRunId.optional(),
		armed: z.string().datetime().optional(),
		until: z.string().datetime().optional()
	})
	.strict()
	.refine((value) => (value.kind === 'answer') === Boolean(value.question))
	.refine((value) => value.option === undefined || value.kind === 'answer')
	.refine((value) => value.confirmed === undefined || value.kind === 'answer')
	.refine(
		(value) =>
			!value.reviewScreenshot ||
			(value.kind === 'answer' &&
				!value.option &&
				Boolean(deliveryReviewKind(value.question)) &&
				value.text.startsWith('Request changes\n'))
	)
	.refine((value) => value.runId === undefined || value.kind === 'message')
	.refine(
		(value) =>
			value.kind !== 'message' ||
			(value.agentId === 'cos' ? value.itemId === 'cos' && !value.runId : Boolean(value.runId))
	)
	.refine((value) => value.kind.startsWith('reminder-') === (value.armed !== undefined))
	.refine((value) => (value.kind === 'reminder-snooze') === (value.until !== undefined));
