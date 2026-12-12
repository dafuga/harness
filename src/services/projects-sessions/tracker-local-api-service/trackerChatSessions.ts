// @harness-uid u_g7kdpz7bel
import { randomUUID } from 'node:crypto';
import { planTrackerItemMutation } from '../../../utils/projects-sessions/planTrackerItemMutation';
import { trackerItemError } from '../../../utils/projects-sessions/trackerItemError';
import type { TrackerChatSession } from '../TrackerLocalApiService.types';
import type { TrackerChatDelivery } from './trackerChatDelivery';
import { itemMutation, itemMutationContext, readItemBody } from './trackerLocalItemMutation';
import type { MessageDependencies } from './trackerLocalMessages.types';

export async function chatEndpoint(
	request: Request,
	parts: string[],
	deps: MessageDependencies,
	chats: TrackerChatDelivery
): Promise<{ status: number; body: object } | undefined> {
	const { registry } = chats;
	if (request.method === 'GET') return readChat(parts, deps, chats);
	if (request.method !== 'POST') return undefined;
	if (parts.length === 3 && parts[2] === 'stop') {
		const row = registry.get(parts[1]);
		if (row.node !== deps.store.node) throw trackerItemError('stop chat on ' + row.node, 409);
		chats.stop(row);
		return { status: 200, body: registry.get(row.id) };
	}
	if (parts.length !== 1) return undefined;
	const body = await readItemBody(request);
	return 'sessionId' in body ? resumeChat(body, chats, deps) : createChat(body, deps, chats);
}
function readChat(parts: string[], deps: MessageDependencies, chats: TrackerChatDelivery) {
	if (parts.length === 1) return { status: 200, body: chats.registry.list() };
	if (parts.length === 2 && parts[1] === 'capabilities')
		return { status: 200, body: deps.options.chatNodes?.() ?? [] };
	return undefined;
}
function resumeChat(
	body: Record<string, unknown>,
	chats: TrackerChatDelivery,
	deps: MessageDependencies
) {
	const { registry } = chats;
	if (typeof body.sessionId !== 'string' || Object.keys(body).length !== 1)
		throw trackerItemError('invalid chat resume');
	const row = registry.get(body.sessionId);
	if (row.node !== deps.store.node) throw trackerItemError('resume chat on ' + row.node, 409);
	if (row.state === 'active') return { status: 200, body: row };
	if (row.role === 'cos' && registry.chief())
		throw trackerItemError('Chief chat already active', 409);
	row.state = 'active';
	if (!chats.start(row)) return { status: 503, body: { error: 'chat adapter unavailable' } };
	try {
		registry.update(row);
	} catch (error) {
		chats.release(row.id);
		throw error;
	}
	return { status: 200, body: registry.get(row.id) };
}

function choice<T extends string>(value: unknown, choices: readonly T[]): value is T {
	return typeof value === 'string' && choices.some((option) => option === value);
}
export function chatSettings(body: Record<string, unknown>, node: string) {
	const { role, provider, model, effort, project = null, node: owner = node } = body;
	if (
		owner !== node ||
		!choice(role, ['chat', 'cos'] as const) ||
		!choice(provider, ['agy', 'claude', 'codex'] as const) ||
		!choice(effort, ['low', 'medium', 'high', 'xhigh', 'max'] as const) ||
		!validName(model) ||
		(project !== null && !validName(project))
	)
		throw trackerItemError('invalid local chat configuration');
	return { role, provider, model, effort, project, node } as const;
}
function validName(value: unknown): value is string {
	return typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,127}$/.test(value);
}
function createChat(
	body: Record<string, unknown>,
	deps: MessageDependencies,
	chats: TrackerChatDelivery
) {
	const { store, items, options, actor } = deps;
	const node = chatHost(body, deps);
	const config = chatSettings(body, node);
	const problem = chats.unavailable(config);
	if (problem) return { status: 503, body: { status: 'refused', error: problem } };
	if (config.role === 'cos' && chats.registry.chief())
		throw trackerItemError('Chief chat already active', 409);
	const title =
		config.role === 'cos' ? 'Chief of Staff model chat' : 'Model chat with ' + config.model;
	const plan = planTrackerItemMutation(
		itemMutation('add', '', { title, kind: 'plan', agent: config.role }, items),
		{ ...itemMutationContext(store, items, options), candidates: [] }
	);
	const now = store.now();
	const row: TrackerChatSession = {
		...config,
		id: randomUUID(),
		item_id: plan.itemId,
		state: 'active',
		conversation_id: null,
		created_at: now,
		updated_at: now
	};
	if (node === store.node && !chats.start(row))
		return { status: 503, body: { error: 'chat adapter unavailable' } };
	const fields =
		options.chatNodes && row.role === 'chat' ? { ...plan.fields, chatSession: row } : plan.fields;
	try {
		store.appendLocal({ itemId: row.item_id, fields, actor }, () => chats.registry.insert(row));
	} catch (error) {
		chats.release(row.id);
		throw error;
	}
	return { status: 201, body: row };
}

function chatHost(body: Record<string, unknown>, deps: MessageDependencies) {
	return deps.options.chatNodes && body.role === 'chat' && validName(body.node)
		? body.node
		: deps.store.node;
}
