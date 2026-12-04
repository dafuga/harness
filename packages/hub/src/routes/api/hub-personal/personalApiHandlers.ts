// @harness-uid u_ogolapbprx
import { z } from 'zod';
import { PersonalMockStore } from '../../../lib/projects-sessions/personalMockStore';
import { PersonalMockStoreError } from '../../../lib/projects-sessions/PersonalMockStoreError';
import {
	PersonalMockProductionError,
	resolvePersonalMockMode
} from '../../../../../../src/utils/projects-sessions/personalMockGuard';
import { hubHttpFailure } from '../[...path]/hub-api-controller/hubHttp';
import { readOverviewText } from '../tracker-overview/trackerOverviewBody';
import type { PersonalApiDeps, PersonalPrivateEnv } from './personalApiHandlers.types';

export type { PersonalApiDeps };

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const error = (status: number, code: string) => Response.json({ error: code }, { status, headers });
const MAX_BODY_BYTES = 96 * 1024;
const id = z.string().min(1).max(80);
const revision = z.int().positive();
const uuid = z.uuid();
const scope = z.enum(['work', 'personal', 'both']);
const personalAction = z.discriminatedUnion('action', [
	z.strictObject({ action: z.literal('set-scope'), scope }),
	z.strictObject({
		action: z.literal('create-agent'),
		name: z.string().trim().min(1).max(80),
		scope: z.enum(['work', 'personal'])
	}),
	z.strictObject({ action: z.literal('add-tool'), agentId: id, tool: z.string().min(1).max(80) }),
	z.strictObject({
		action: z.literal('add-channel'),
		agentId: id,
		channel: z.string().min(1).max(40)
	}),
	z.strictObject({
		action: z.literal('remove-channel'),
		agentId: id,
		channel: z.string().min(1).max(40)
	}),
	z.strictObject({
		action: z.literal('chat-message'),
		agentId: id,
		text: z.string().trim().min(1).max(2000)
	}),
	z.strictObject({
		action: z.literal('draft-edit'),
		id: uuid,
		revision,
		body: z.string().min(1).max(4000)
	}),
	z.strictObject({ action: z.literal('draft-send'), id: uuid, revision }),
	z.strictObject({ action: z.literal('draft-discard'), id: uuid, revision })
]);
/** Same wire shape as the live owner drafts API, so the Hub client needs no mock branch. */
const outgoingAction = z.discriminatedUnion('action', [
	z.strictObject({
		id: uuid,
		revision,
		action: z.literal('edit'),
		message: z.strictObject({ body: z.string().min(1).max(4000) })
	}),
	z.strictObject({ id: uuid, revision, action: z.literal('discard') }),
	z.strictObject({ id: uuid, revision, action: z.literal('send') })
]);

let shared: PersonalMockStore | undefined;

/** One in-memory store per process, shared by the Hub personal API and the outgoing-drafts route. */
export function sharedPersonalMockStore(): PersonalMockStore {
	shared ??= new PersonalMockStore();
	return shared;
}

/**
 * The shared mock store when HARNESS_PERSONAL_MOCK=1 is allowed for this host, otherwise null.
 * A refused production request gets null, so the live path or a 503 handles it.
 */
export function personalStoreFor(
	privateEnv: PersonalPrivateEnv,
	host: string
): PersonalMockStore | null {
	const env = Object.fromEntries(
		Object.entries(privateEnv).filter(
			(entry): entry is [string, string] => typeof entry[1] === 'string'
		)
	);
	try {
		return resolvePersonalMockMode(env, { host }).enabled ? sharedPersonalMockStore() : null;
	} catch (cause) {
		if (cause instanceof PersonalMockProductionError) return null;
		throw cause;
	}
}

/** Owner-only Work/Personal API. Signed out gets 401; any other actor gets 403. */
export async function servePersonal(request: Request, deps: PersonalApiDeps): Promise<Response> {
	const denied = await ownerGate(request, deps, 401);
	if (denied) return denied;
	const store = deps.store;
	if (!store) {
		if (deps.allowLiveFallback && request.method === 'GET') {
			return Response.json(
				{
					mock: false,
					scope: 'both',
					agents: [],
					drafts: [],
					replyTasks: [],
					reminders: [],
					calendarItems: [],
					chess: null
				},
				{ headers }
			);
		}
		return error(503, 'personal-unavailable');
	}
	if (request.method === 'GET') return Response.json(store.snapshot(), { headers });
	if (request.method !== 'POST') return error(405, 'method-not-allowed');
	const body = await boundedJson(request);
	if (body instanceof Response) return body;
	const parsed = personalAction.safeParse(body);
	if (!parsed.success) return error(400, 'invalid-request');
	return runStoreAction(() => applyPersonalAction(store, parsed.data));
}

/** Outgoing drafts served from the mock store when mock mode is on. Mirrors the live owner route. */
export async function serveMockOutgoingDrafts(
	request: Request,
	deps: PersonalApiDeps
): Promise<Response> {
	const denied = await ownerGate(request, deps, 403);
	if (denied) return denied;
	const store = deps.store;
	if (!store) return error(503, 'drafts-unavailable');
	if (request.method === 'GET') return Response.json(store.listDrafts(), { headers });
	if (request.method !== 'POST') return error(405, 'method-not-allowed');
	const body = await boundedJson(request);
	if (body instanceof Response) return body;
	const parsed = outgoingAction.safeParse(body);
	if (!parsed.success) return error(400, 'invalid-request');
	return runStoreAction(() => applyOutgoingAction(store, parsed.data));
}

/** Signed out gets `signedOut` (401 for the Personal API, 403 like the live drafts route). */
async function ownerGate(
	request: Request,
	deps: PersonalApiDeps,
	signedOut: 401 | 403
): Promise<Response | null> {
	const session = await deps.sessions?.resolve(request);
	if (!session) return error(signedOut, signedOut === 401 ? 'unauthorized' : 'forbidden');
	if (!deps.ownerId || session.actor.id !== deps.ownerId || session.resource !== 'projects') {
		return error(403, 'forbidden');
	}
	return null;
}

async function boundedJson(request: Request): Promise<unknown> {
	try {
		const text = await readOverviewText(request, MAX_BODY_BYTES);
		return JSON.parse(text) as unknown;
	} catch (cause) {
		if (cause instanceof SyntaxError) return error(400, 'invalid-request');
		return hubHttpFailure(cause);
	}
}

function applyPersonalAction(store: PersonalMockStore, input: z.infer<typeof personalAction>) {
	switch (input.action) {
		case 'set-scope':
			return { scope: store.setScope(input.scope) };
		case 'create-agent':
			store.createAgent({ name: input.name, scope: input.scope });
			return store.snapshot();
		case 'add-tool':
			store.addTool(input.agentId, input.tool);
			return store.snapshot();
		case 'add-channel':
			store.addChannel(input.agentId, input.channel);
			return store.snapshot();
		case 'remove-channel':
			store.removeChannel(input.agentId, input.channel);
			return store.snapshot();
		case 'chat-message':
			store.sendAgentChatMessage(input.agentId, input.text);
			return store.snapshot();
		case 'draft-edit':
			store.editDraft(input.id, input.revision, input.body);
			return store.snapshot();
		case 'draft-send':
			store.sendDraft(input.id, input.revision);
			return store.snapshot();
		case 'draft-discard':
			store.discardDraft(input.id, input.revision);
			return store.snapshot();
	}
}

function applyOutgoingAction(store: PersonalMockStore, input: z.infer<typeof outgoingAction>) {
	if (input.action === 'edit') return store.editDraft(input.id, input.revision, input.message.body);
	if (input.action === 'discard') return store.discardDraft(input.id, input.revision);
	return store.sendDraft(input.id, input.revision);
}

function runStoreAction(run: () => unknown): Response {
	try {
		return Response.json(run(), { headers });
	} catch (cause) {
		if (cause instanceof PersonalMockStoreError && cause.kind === 'not-found') {
			return error(404, 'not-found');
		}
		if (cause instanceof PersonalMockStoreError && cause.kind === 'revision-conflict') {
			return error(409, 'revision-conflict');
		}
		throw cause;
	}
}
