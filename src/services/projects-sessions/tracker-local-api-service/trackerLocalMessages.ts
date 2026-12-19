// @harness-uid u_g7kdpz7bel
import { randomUUID } from 'node:crypto';
import { TrackerChatSessionRepository } from '../../../repositories/projects-sessions/TrackerChatSessionRepository';
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { planTrackerItemMutation } from '../../../utils/projects-sessions/planTrackerItemMutation';
import { trackerItemError } from '../../../utils/projects-sessions/trackerItemError';
import {
	formatHubMessageNote,
	formatHubReplyNote,
	hubMessageId,
	hubMessageItem,
	hubMessageLine,
	hubSessionMessages
} from '../../../utils/projects-sessions/hubSessionMessages';
import type { HubMessageTarget } from '../../../utils/projects-sessions/hubSessionMessages.types';
import type { TrackerLocalApiOptions } from '../TrackerLocalApiService.types';
import { itemMutation, itemMutationContext, readItemBody } from './trackerLocalItemMutation';
import type { MessageDependencies, RequestTarget } from './trackerLocalMessages.types';

/** The thread item Chief of Staff's Hub messages live on; created on the first message. */
export const cosChatTitle = 'Hub chat with Chief of Staff';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const chatSessionId = /^[a-z0-9_-]{1,80}$/i;

/** `POST /messages` stores one Hub message; `POST /messages/<id>/reply` answers it. */
export async function trackerMessageEndpoint(
	request: Request,
	parts: string[],
	dependencies: MessageDependencies
): Promise<{ status: number; body: object } | undefined> {
	if (request.method !== 'POST') return undefined;
	if (parts.length === 1) return storeMessage(await readItemBody(request), dependencies);
	if (parts.length === 3 && parts[2] === 'reply')
		return replyTo(parts[1], await readItemBody(request), dependencies);
	return undefined;
}

/** Route only to one live run of the resolved item. The existing message queue pins that run. */
export function storeTrackerPeerMessage(
	target: string,
	text: unknown,
	dependencies: MessageDependencies
) {
	const item = dependencies.items.resolve(target).id;
	const runs = dependencies.options.runs?.list({ itemId: item }) ?? [];
	const active = runs.filter(
		(run) => run.state === 'running' && run.ended_at === null && run.node && run.tmux
	);
	const [run] = active;
	if (active.length !== 1 || !run.node)
		throw trackerItemError('peer alert needs exactly one running session on the target item', 409);
	storeMessage(
		{ id: randomUUID(), text, target: { item, node: run.node, run: run.id } },
		dependencies
	);
	return { item_id: item, target, kind: 'peer' };
}

function storeMessage(body: Record<string, unknown>, dependencies: MessageDependencies) {
	const text = messageText(body.text);
	if (typeof body.id !== 'string' || !uuid.test(body.id)) throw trackerItemError('invalid id');
	const target = messageTarget(body.target);
	const resolved = resolveTarget(target, dependencies);
	const id = hubMessageId(resolved.itemId, body.id);
	if (!id) throw trackerItemError('invalid message item');
	const receipt = { id, item: resolved.itemId, status: 'stored' };
	if (thread(dependencies.items, resolved.itemId).some((message) => message.id === id))
		return { status: 200, body: receipt };
	if (resolved.refused)
		return { status: 409, body: { error: resolved.refused, status: 'refused' } };
	note(dependencies, resolved.itemId, formatHubMessageNote(id, resolved.where, text));
	return { status: 201, body: receipt };
}

function resolveTarget(
	target: RequestTarget,
	dependencies: MessageDependencies
): { itemId: string; where: HubMessageTarget; refused?: string } {
	if (target.kind === 'cos') return { itemId: cosChatItem(dependencies), where: target };
	if (target.kind === 'chat') {
		const session = new TrackerChatSessionRepository(dependencies.store.database).get(
			target.sessionId
		);
		if (!session) throw trackerItemError(`no chat session "${target.sessionId}"`, 404);
		return {
			itemId: session.item_id,
			where: target,
			...(session.state === 'stopped' && { refused: 'that chat session has ended' })
		};
	}
	const itemId = exactItem(dependencies, target.item);
	return {
		itemId,
		where: { kind: 'run', node: target.node, runId: target.run },
		...(endedRun(target, itemId, dependencies.options) && { refused: 'that session has ended' })
	};
}

function replyTo(id: string, body: Record<string, unknown>, dependencies: MessageDependencies) {
	const itemId = hubMessageItem(id);
	if (!itemId) throw trackerItemError('invalid message id');
	const text = messageText(body.text);
	const known = Boolean(exactItem(dependencies, itemId, false));
	if (!known || !thread(dependencies.items, itemId).some((message) => message.id === id))
		throw trackerItemError(`no Hub message ${id}`, 404);
	note(dependencies, itemId, formatHubReplyNote(id, text));
	return { status: 200, body: { id, item: itemId, status: 'acknowledged' } };
}

function messageText(value: unknown): string {
	const text = typeof value === 'string' ? hubMessageLine(value) : '';
	if (!text || text.length > 2000) throw trackerItemError('message text must be 1-2000 characters');
	return text;
}

function messageTarget(value: unknown): RequestTarget {
	if (value === 'cos') return { kind: 'cos' };
	const raw = (value ?? {}) as Record<string, unknown>;
	if (raw.kind === 'chat') return parseChatTarget(raw.sessionId);
	return parseRunTarget(raw);
}

function parseChatTarget(sessionId: unknown): Extract<RequestTarget, { kind: 'chat' }> {
	if (typeof sessionId !== 'string' || !chatSessionId.test(sessionId))
		throw trackerItemError('target.sessionId must be a valid chat session id');
	return { kind: 'chat', sessionId };
}

function parseRunTarget(raw: Record<string, unknown>): Extract<RequestTarget, { kind: 'run' }> {
	const { item, node, run } = raw;
	const valid =
		typeof item === 'string' &&
		typeof node === 'string' &&
		/^[^\s#]{1,100}$/.test(node) &&
		typeof run === 'number' &&
		Number.isSafeInteger(run) &&
		run >= 1;
	if (!valid)
		throw trackerItemError(
			'target must be "cos", { kind: "chat", sessionId }, or { item, node, run }'
		);
	return { kind: 'run', item, node, run };
}

/** A run this computer knows has ended, or belongs to another item, is never written to. */
function endedRun(
	target: Extract<RequestTarget, { kind: 'run' }>,
	itemId: string,
	options: TrackerLocalApiOptions
): boolean {
	const known = options.runs
		?.list({ itemId })
		.find((run) => run.id === target.run && (run.node ?? null) === target.node);
	return Boolean(known && (known.ended_at !== null || known.state !== 'running'));
}

/** Exact ids only: a prefix that happens to match another item never receives a message. */
function exactItem({ store }: MessageDependencies, id: string, required = true): string {
	const row = store.database
		.prepare('SELECT id FROM items WHERE id = ? AND deleted = 0')
		.get(id) as { id: string } | undefined;
	if (!row && required) throw trackerItemError(`no item "${id}"`, 404);
	return row?.id ?? '';
}

function thread(items: TrackerItemReadRepository, itemId: string) {
	return hubSessionMessages(items.getStored(itemId).notes_log);
}

function note({ store, actor }: MessageDependencies, itemId: string, text: string) {
	store.appendLocal({ itemId, fields: { 'note+': text }, actor });
}

/** The oldest live Chief of Staff chat item, so every computer converges on one thread. */
function cosChatItem({ store, items, options, actor }: MessageDependencies): string {
	const existing = store.database
		.prepare(
			`SELECT id FROM items WHERE deleted = 0 AND agent = 'cos' AND kind = 'plan' AND title = ?
			 ORDER BY created_at, id LIMIT 1`
		)
		.get(cosChatTitle) as { id: string } | undefined;
	if (existing) return existing.id;
	const body = { title: cosChatTitle, kind: 'plan', owner: 'Chief of Staff', agent: 'cos' };
	const context = itemMutationContext(store, items, options);
	const plan = planTrackerItemMutation(itemMutation('add', '', body, items), {
		...context,
		candidates: []
	});
	store.appendLocal({ itemId: plan.itemId, fields: plan.fields, actor });
	return plan.itemId;
}
