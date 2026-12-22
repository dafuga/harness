import { z } from 'zod';
import { env } from '$env/dynamic/private';
import { applyChangeOnce } from '@dafuga01/factory-runtime/modules/applyChangeOnce';
import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { confirmReceipt } from '@dafuga01/factory-runtime/modules/confirmReceipt';
import { respond } from '@dafuga01/factory-runtime/modules/respond';
import { sanitizeText } from '$reports/lib/projects-sessions/project-overview/projectOverviewPrivacy';
import type {
	HomeChatInput,
	HomeChatReceipt
} from '$reports/lib/projects-sessions/hub-home/homeChat.types';
import { hubEnvConfig } from '../../configs/development-tooling/hubEnvConfig';
import { chatReceipt, queueChat } from '../../routes/api/hub-home/homeChatStore';
import type { HomeDeps } from '../../routes/api/hub-home/homePolicy.types';
import { ringAccount } from '../../routes/api/sync/syncAccount';
import { readOverviewText } from '../../routes/api/tracker-overview/trackerOverviewBody';
import { overviewSessions } from '../../routes/api/tracker-overview/trackerOverviewPolicy';
import type { HubApiFactoryEvent } from './hubApiFactoryDispatch.types';

// 1. The owner, on either kind of session.
const access = checkAccess({ who: 'owner', allow: [{ kind: 'browser' }, { kind: 'native' }] });
// 2. The same feedback sent again is saved once.
const once = applyChangeOnce({ revision: 'none', journalPrefix: '', fence: false });
// 4. Only the same id, sent or queued, counts.
const confirm = confirmReceipt({ outcomes: ['sent', 'queued'] });
// 5. Private JSON, never cached.
const { json } = respond({ refusals: {} });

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

/** A mismatch or a missing receipt only words the refusal; it is never a success. */
export function feedbackResult(intent: HomeChatInput, receipt: HomeChatReceipt | null) {
	const sameId = !!receipt && receipt.id === intent.id;
	const stored = confirm(receipt, {
		parse: () => (sameId ? receipt : undefined),
		match: ({ status, messageId }) => {
			if (status === 'sent')
				return messageId === undefined || messageId.trim() ? 'sent' : undefined;
			return status === 'queued' ? 'queued' : undefined;
		}
	});
	if (stored.confirmed)
		return { status: stored.outcome === 'sent' ? 201 : 202, received: stored.outcome === 'sent' };
	return { status: !sameId || receipt.status === 'sent' ? 503 : 409, received: false };
}

type FeedbackDeps = Pick<HomeDeps, 'ownerId' | 'sessions' | 'db' | 'accounts' | 'now'>;
const reply = (status: number, received = false) => json({ received }, status);

/** 3. save-feedback-for-agent: queues the cleaned note; a repeat answers from what is stored. */
async function saveFeedbackForAgent(
	db: D1Database,
	actor: string,
	intent: HomeChatInput,
	deps: FeedbackDeps
) {
	const prior = await chatReceipt(db, actor, intent.id, deps.now);
	let queue = false;
	// The id is a digest of account and content, so the same id is the same feedback.
	const applied = once(
		{ id: intent.id, hash: intent.id, payload: intent },
		{
			find: () => (prior ? { hash: intent.id, answer: prior } : undefined),
			read: () => ({ state: null, revision: 0 }),
			write: () => {
				queue = true;
				return { revision: 0 };
			}
		},
		(state) => ({ ok: true, state, answer: null as HomeChatReceipt | null })
	);
	const receipt = queue
		? await queueChat(db, actor, intent, deps.now)
		: applied.applied || applied.reason !== 'duplicate'
			? null
			: applied.answer;
	if (receipt?.status === 'queued') await ringAccount(deps.accounts ?? null, actor, 'chat');
	return receipt;
}

export async function submitFeedback(request: Request, deps: FeedbackDeps) {
	const session = await deps.sessions?.resolve(request);
	const allowed = access(session, deps.ownerId);
	if (!allowed.allowed) return reply(403);
	let input: unknown;
	try {
		input = JSON.parse(await readOverviewText(request, 8192));
	} catch {
		return reply(400);
	}
	const intent = await prepareFeedback(input, allowed.actorId);
	if (!intent) return reply(400);
	if (!deps.db) return reply(503);
	const receipt = await saveFeedbackForAgent(deps.db, allowed.actorId, intent, deps);
	const result = feedbackResult(intent, receipt);
	return reply(result.status, result.received);
}

/** FeedbackServerFactory: POST /api/feedback. */
export async function serveFeedback({ request, platform }: HubApiFactoryEvent): Promise<Response> {
	const config = hubEnvConfig({ ...env, ...platform?.env });
	return submitFeedback(request, {
		ownerId: config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID,
		sessions: overviewSessions(config),
		db: config.DB,
		accounts: config.ACCOUNT_SYNC,
		now: Date.now()
	});
}
