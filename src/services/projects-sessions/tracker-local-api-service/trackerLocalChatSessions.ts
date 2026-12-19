// @harness-uid u_g7kdpz7bel
import { randomUUID } from 'node:crypto';
import {
	TrackerChatSessionRepository,
	type TrackerChatSessionEffort,
	type TrackerChatSessionFilter,
	type TrackerChatSessionProvider,
	type TrackerChatSessionRole,
	type TrackerChatSessionState
} from '../../../repositories/projects-sessions/TrackerChatSessionRepository';
import { planTrackerItemMutation } from '../../../utils/projects-sessions/planTrackerItemMutation';
import { trackerItemError } from '../../../utils/projects-sessions/trackerItemError';
import { itemMutation, itemMutationContext, readItemBody } from './trackerLocalItemMutation';
import { cosChatTitle } from './trackerLocalMessages';
import { trackerResponse } from './trackerLocalResponse';
import type { ChatSessionDependencies } from './trackerLocalChatSessions.types';

const roles = new Set<TrackerChatSessionRole>(['cos', 'chat']);
const providers = new Set<TrackerChatSessionProvider>(['agy', 'claude', 'codex']);
const efforts = new Set<TrackerChatSessionEffort>(['low', 'medium', 'high', 'xhigh', 'max']);
const states = new Set<TrackerChatSessionState>(['idle', 'responding', 'tool', 'stopped']);
const safeId = /^[a-z0-9_-]{1,80}$/i;

/** Handles `GET /chat-sessions`, `POST /chat-sessions`, and `POST /chat-sessions/:id/stop`. */
export async function trackerChatSessionEndpoint(
	request: Request,
	parts: string[],
	dependencies: ChatSessionDependencies
): Promise<Response> {
	const url = new URL(request.url);
	let result: { status: number; body: object } | undefined;
	if (request.method === 'GET' && parts.length === 1)
		result = listSessions(Object.fromEntries(url.searchParams), dependencies);
	else if (request.method === 'POST' && parts.length === 1)
		result = createSession(await readItemBody(request), dependencies);
	else if (request.method === 'POST' && parts.length === 3 && parts[2] === 'stop')
		result = stopSession(parts[1], dependencies);
	return result
		? trackerResponse(result.status, result.body)
		: trackerResponse(404, { error: `no route ${request.method} /${parts.join('/')}` });
}

function listSessions(
	query: Record<string, string>,
	{ store }: ChatSessionDependencies
): { status: number; body: object } {
	const filter: TrackerChatSessionFilter = {};
	if (query.role) filter.role = parseEnum(query.role, roles, 'role');
	if (query.state) filter.state = parseEnum(query.state, states, 'state');
	if (query.node) filter.node = query.node.trim();
	if (query.project) filter.project = query.project.trim();
	const repo = new TrackerChatSessionRepository(store.database);
	return { status: 200, body: repo.list(filter) };
}

function createSession(
	body: Record<string, unknown>,
	dependencies: ChatSessionDependencies
): { status: number; body: object } {
	const role = body.role === undefined ? 'chat' : parseEnum(body.role, roles, 'role');
	const provider = parseEnum(body.provider, providers, 'provider');
	const model = requireText(body.model, 'model', 120);
	const effort = body.effort === undefined ? 'medium' : parseEnum(body.effort, efforts, 'effort');
	const node =
		body.node === undefined ? dependencies.store.node : requireText(body.node, 'node', 100);
	const project = optionalText(body.project, 120);
	const conversationId = optionalText(body.conversation_id ?? body.conversationId, 200);
	const title =
		optionalText(body.title, 200) ?? (role === 'cos' ? cosChatTitle : `Chat with ${model}`);
	const id = createSessionId(body.id);
	const itemId = createThreadItem(dependencies, { role, title, project });
	const now = new Date(dependencies.options.now?.() ?? dependencies.store.now()).toISOString();
	const repo = new TrackerChatSessionRepository(dependencies.store.database);
	const session = repo.create({
		id,
		role,
		provider,
		model,
		effort,
		node,
		project,
		item_id: itemId,
		conversation_id: conversationId,
		now
	});
	return { status: 201, body: session };
}

function stopSession(
	id: string,
	{ store, options }: ChatSessionDependencies
): { status: number; body: object } {
	const repo = new TrackerChatSessionRepository(store.database);
	const existing = repo.get(id);
	if (!existing) throw trackerItemError(`no chat session "${id}"`, 404);
	options.stopChatSession?.(id);
	const now = new Date(options.now?.() ?? store.now()).toISOString();
	return { status: 200, body: repo.stop(id, now)! };
}

function createThreadItem(
	{ store, items, options, actor }: ChatSessionDependencies,
	spec: { role: TrackerChatSessionRole; title: string; project: string | null }
): string {
	const body: Record<string, string> = {
		title: spec.title,
		kind: 'plan',
		owner: spec.role === 'cos' ? 'Chief of Staff' : 'Daniel',
		agent: spec.role,
		...(spec.project ? { project: spec.project } : {})
	};
	const context = itemMutationContext(store, items, options);
	const plan = planTrackerItemMutation(itemMutation('add', '', body, items), {
		...context,
		candidates: []
	});
	store.appendLocal({ itemId: plan.itemId, fields: plan.fields, actor });
	return plan.itemId;
}

function createSessionId(raw: unknown): string {
	if (raw === undefined) return randomUUID().replace(/-/g, '').slice(0, 12);
	if (typeof raw !== 'string' || !safeId.test(raw))
		throw trackerItemError('invalid chat session id');
	return raw;
}

function parseEnum<T extends string>(value: unknown, allowed: ReadonlySet<T>, name: string): T {
	if (typeof value === 'string' && allowed.has(value as T)) return value as T;
	throw trackerItemError(`invalid ${name}`);
}

function requireText(value: unknown, name: string, max: number): string {
	const trimmed = typeof value === 'string' ? value.trim() : '';
	if (!trimmed || trimmed.length > max) throw trackerItemError(`${name} is required`);
	return trimmed;
}

function optionalText(value: unknown, max: number): string | null {
	if (value === undefined || value === null || value === '') return null;
	if (typeof value !== 'string') throw trackerItemError('expected string');
	const trimmed = value.trim();
	return trimmed ? trimmed.slice(0, max) : null;
}
