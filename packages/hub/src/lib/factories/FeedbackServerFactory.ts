import { z } from 'zod';
import { sanitizeText } from '$reports/lib/projects-sessions/project-overview/projectOverviewPrivacy';
import type {
	HomeChatInput,
	HomeChatReceipt
} from '$reports/lib/projects-sessions/hub-home/homeChat.types';

const feedback = z
	.object({
		id: z.uuid(),
		category: z.enum(['bug', 'design', 'idea']),
		route: z
			.string()
			.regex(
				/^\/(?:tasks|projects|explore|reminders|settings|tracker-overview|x-feed|plans|agents|schedules|home|chat|parts|quota|sign-in)?$/
			),
		note: z
			.string()
			.transform((value) =>
				value
					.replace(/\r\n?/g, '\n')
					.replace(/\n{2,}/g, '\n')
					.trim()
			)
			.pipe(
				z
					.string()
					.min(1)
					.max(1500)
					.refine((value) => sanitizeText(value) === value)
			)
	})
	.strict();

/** Scope the retry key to the accepted content, even if a client reuses a submission id. */
export async function prepareFeedback(
	input: unknown,
	actor: string
): Promise<HomeChatInput | null> {
	const trimmedActor = actor?.trim();
	const parsed = feedback.safeParse(input);
	if (!trimmedActor || !parsed.success) return null;
	const { id, category, route, note } = parsed.data;
	const text = '[Hub ' + category + ' · ' + route + '] ' + note;
	const bytes = new TextEncoder().encode(JSON.stringify([trimmedActor, id.toLowerCase(), text]));
	const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
	const hex = Array.from(digest.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
	const key = [
		hex.slice(0, 8),
		hex.slice(8, 12),
		'8' + hex.slice(13, 16),
		'a' + hex.slice(17, 20),
		hex.slice(20)
	].join('-');
	return { id: key, kind: 'feedback', itemId: 'feedback', agentId: 'cos', question: null, text };
}

export function feedbackResult(intent: HomeChatInput, receipt: HomeChatReceipt | null) {
	if (!receipt || receipt.id !== intent.id) return { status: 503, received: false };
	if (receipt.status === 'sent') {
		if (receipt.messageId !== undefined && !receipt.messageId.trim())
			return { status: 503, received: false };
		return { status: 201, received: true };
	}
	return { status: receipt.status === 'queued' ? 202 : 409, received: false };
}
