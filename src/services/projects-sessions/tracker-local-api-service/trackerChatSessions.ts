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
	if (parts.length === 1 && request.method === 'GET') return { status: 200, body: registry.list() };
	if (request.method !== 'POST') return undefined;
	if (parts.length === 3 && parts[2] === 'stop') {
		const row = registry.get(parts[1]);
		chats.stop(row);
		return { status: 200, body: registry.get(row.id) };
	}
	if (parts.length !== 1) return undefined;
	const body = await readItemBody(request);
	return 'sessionId' in body ? resumeChat(body, chats) : createChat(body, deps, chats);
}
function resumeChat(body: Record<string, unknown>, chats: TrackerChatDelivery) {
	const { registry } = chats;
	if (typeof body.sessionId !== 'string' || Object.keys(body).length !== 1)
		throw trackerItemError('invalid chat resume');
	const row = registry.get(body.sessionId);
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
function settings(body: Record<string, unknown>, node: string) {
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
	const config = settings(body, store.node);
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
	if (!chats.start(row)) return { status: 503, body: { error: 'chat adapter unavailable' } };
	try {
		store.appendLocal({ itemId: row.item_id, fields: plan.fields, actor }, () =>
			chats.registry.insert(row)
		);
	} catch (error) {
		chats.release(row.id);
		throw error;
	}
	return { status: 201, body: row };
}
