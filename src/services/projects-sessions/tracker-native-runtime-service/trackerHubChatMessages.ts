// @harness-uid u_bl6xl2h4a3
import type { ModelChatSessionAdapter } from '../../../adapters/agents-providers/AgyChatSessionAdapter.types';
import {
	TrackerChatSessionRepository,
	type TrackerChatSession
} from '../../../repositories/projects-sessions/TrackerChatSessionRepository';
import {
	formatHubDeliveredNote,
	formatHubRefusedNote,
	formatHubReplyNote
} from '../../../utils/projects-sessions/hubSessionMessages';
import type { HubThreadMessage } from '../../../utils/projects-sessions/hubSessionMessages.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { pendingHubMessages, recordHubReceipt } from './trackerHubMessageNotes';
import type { HubChatDelivery, HubChatDeliveryRunner } from './trackerHubChatMessages.types';

/**
 * On the owning node, feeds pending Hub messages addressed to a `chat_session` (or `cos` when an
 * active `cos` chat session is registered on this node) into `ModelChatSessionAdapter.sendTurn`,
 * then records delivery and the assistant's reply note automatically.
 */
export function trackerHubChatDelivery(input: HubChatDelivery): HubChatDeliveryRunner {
	const { store, createAdapter } = input;
	const now = input.now ?? Date.now;
	const repo = new TrackerChatSessionRepository(store.database);
	const adapters = new Map<string, ModelChatSessionAdapter>();
	const busy = new Set<string>();

	const stop = (sessionId: string) => {
		const adapter = adapters.get(sessionId);
		adapters.delete(sessionId);
		adapter?.stop();
	};

	const deliver = async () => {
		for (const { itemId, message } of pendingHubMessages(store, now())) {
			const resolved = resolveTargetSession(repo, store.node, message);
			if (!resolved) continue;
			if ('refused' in resolved) {
				recordHubReceipt(store, itemId, formatHubRefusedNote(message.id, resolved.refused));
				continue;
			}
			const { session } = resolved;
			if (busy.has(session.id)) continue;
			const adapter = resolveAdapter(adapters, session, createAdapter);
			if (!adapter) {
				recordHubReceipt(
					store,
					itemId,
					formatHubRefusedNote(message.id, `chat session ${session.id}: adapter unavailable`)
				);
				continue;
			}
			busy.add(session.id);
			try {
				await runTurn(store, repo, adapter, { itemId, message, session, now });
			} finally {
				busy.delete(session.id);
			}
		}
	};

	return { deliver, stop };
}

function resolveTargetSession(
	repo: TrackerChatSessionRepository,
	node: string,
	message: HubThreadMessage
): { session: TrackerChatSession } | { refused: string } | null {
	if (message.target.kind === 'cos') {
		const session = repo.findActiveByRole('cos', node);
		return session ? { session } : null;
	}
	if (message.target.kind !== 'chat') return null;
	const session = repo.get(message.target.sessionId);
	if (!session) return { refused: `chat session ${message.target.sessionId} does not exist` };
	if (session.node !== node) return null;
	if (session.state === 'stopped') return { refused: `chat session ${session.id} has stopped` };
	return { session };
}

function resolveAdapter(
	adapters: Map<string, ModelChatSessionAdapter>,
	session: TrackerChatSession,
	createAdapter: HubChatDelivery['createAdapter']
): ModelChatSessionAdapter | undefined {
	const existing = adapters.get(session.id);
	if (existing && existing.status !== 'stopped') return existing;
	const created = createAdapter(session);
	if (created) adapters.set(session.id, created);
	return created;
}

async function runTurn(
	store: TrackerPersistenceService,
	repo: TrackerChatSessionRepository,
	adapter: ModelChatSessionAdapter,
	context: {
		itemId: string;
		message: HubThreadMessage;
		session: TrackerChatSession;
		now: () => number;
	}
) {
	const { itemId, message, session, now } = context;
	repo.update(session.id, { state: 'responding', updated_at: iso(now) });
	const unsubscribe = adapter.onDelta((delta) => {
		if (delta.type === 'tool')
			repo.update(session.id, {
				state: delta.active ? 'tool' : 'responding',
				updated_at: iso(now)
			});
	});
	try {
		const reply = await adapter.sendTurn(message.text);
		const state = adapter.status === 'stopped' ? 'stopped' : 'idle';
		repo.update(session.id, {
			state,
			conversation_id: adapter.conversationId ?? session.conversation_id,
			updated_at: iso(now)
		});
		recordHubReceipt(store, itemId, formatHubDeliveredNote(message.id, `chat:${session.id}`));
		if (reply.trim() && !hasRecordedReply(store, itemId, message.id)) {
			store.appendLocal({
				itemId,
				fields: { 'note+': formatHubReplyNote(message.id, reply) },
				actor: session.role === 'cos' ? 'Chief of Staff' : session.model
			});
		}
	} catch (error) {
		const state = adapter.status === 'stopped' ? 'stopped' : 'idle';
		repo.update(session.id, {
			state,
			conversation_id: adapter.conversationId ?? session.conversation_id,
			updated_at: iso(now)
		});
		const detail = error instanceof Error ? error.message : String(error);
		recordHubReceipt(
			store,
			itemId,
			formatHubRefusedNote(message.id, `chat session ${session.id}: ${detail}`)
		);
	} finally {
		unsubscribe();
	}
}

function hasRecordedReply(store: TrackerPersistenceService, itemId: string, messageId: string) {
	const row = store.database
		.prepare('SELECT 1 FROM item_notes WHERE item_id = ? AND text LIKE ? LIMIT 1')
		.get(itemId, `Reply to Hub message ${messageId}: %`);
	return row !== undefined;
}

function iso(now: () => number): string {
	return new Date(now()).toISOString();
}
