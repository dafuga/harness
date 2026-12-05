import type { z } from 'zod';
import { HubPersonalStore } from '../../../lib/projects-sessions/hubPersonalStore';
import { PersonalMockStore } from '../../../lib/projects-sessions/personalMockStore';
import { PersonalMockStoreError } from '../../../lib/projects-sessions/PersonalMockStoreError';
import {
	PersonalMockProductionError,
	resolvePersonalMockMode
} from '../../../../../../src/utils/projects-sessions/personalMockGuard';
import { hubHttpFailure } from '../[...path]/hub-api-controller/hubHttp';
import { readOverviewText } from '../tracker-overview/trackerOverviewBody';
import type { PersonalApiDeps } from './personalApiHandlers.types';
import { outgoingAction, personalAction } from './personalApiSchemas';

export type { PersonalApiDeps };

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const error = (status: number, code: string) => Response.json({ error: code }, { status, headers });
const MAX_BODY_BYTES = 96 * 1024;
let shared: PersonalMockStore | undefined;

/** One in-memory store per process, shared by the Hub personal API and the outgoing-drafts route. */
export function sharedPersonalMockStore(): PersonalMockStore {
	shared ??= new PersonalMockStore();
	return shared;
}

/** Shared mock store when HARNESS_PERSONAL_MOCK=1 is allowed for this host, otherwise null. */
export function personalStoreFor(
	privateEnv: Record<string, unknown>,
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
	if (!store) return serveLivePersonal(request, deps);
	if (request.method === 'GET') return Response.json(store.snapshot(), { headers });
	if (request.method !== 'POST') return error(405, 'method-not-allowed');
	const parsed = await parseAction(request, personalAction);
	if (parsed instanceof Response) return parsed;
	return runStoreAction(() => applyMockAction(store, parsed));
}

async function serveLivePersonal(request: Request, deps: PersonalApiDeps): Promise<Response> {
	const live = deps.bucket && deps.ownerId ? new HubPersonalStore(deps.bucket, deps.ownerId) : null;
	if (!live) {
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
	if (request.method === 'GET') return Response.json(await live.snapshot(), { headers });
	if (request.method !== 'POST') return error(405, 'method-not-allowed');
	const parsed = await parseAction(request, personalAction);
	if (parsed instanceof Response) return parsed;
	return runAsyncStoreAction(() => applyLiveAction(live, parsed));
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
	const parsed = await parseAction(request, outgoingAction);
	if (parsed instanceof Response) return parsed;
	return runStoreAction(() => applyOutgoingAction(store, parsed));
}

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

async function parseAction<T extends z.ZodType>(
	request: Request,
	schema: T
): Promise<z.infer<T> | Response> {
	let body: unknown;
	try {
		body = JSON.parse(await readOverviewText(request, MAX_BODY_BYTES)) as unknown;
	} catch (cause) {
		return cause instanceof SyntaxError ? error(400, 'invalid-request') : hubHttpFailure(cause);
	}
	const parsed = schema.safeParse(body);
	return parsed.success ? parsed.data : error(400, 'invalid-request');
}

function applyMockAction(store: PersonalMockStore, input: z.infer<typeof personalAction>) {
	switch (input.action) {
		case 'set-scope':
			return { scope: store.setScope(input.scope) };
		case 'create-agent':
			store.createAgent(input);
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

async function applyLiveAction(store: HubPersonalStore, input: z.infer<typeof personalAction>) {
	switch (input.action) {
		case 'set-scope':
			return store.setScope(input.scope);
		case 'create-agent':
			return store.createAgent(input);
		case 'add-tool':
			return store.addTool(input.agentId, input.tool);
		case 'add-channel':
			return store.addChannel(input.agentId, input.channel);
		case 'remove-channel':
			return store.removeChannel(input.agentId, input.channel);
		default:
			return error(503, 'personal-unavailable');
	}
}

function applyOutgoingAction(store: PersonalMockStore, input: z.infer<typeof outgoingAction>) {
	if (input.action === 'edit') return store.editDraft(input.id, input.revision, input.message.body);
	if (input.action === 'discard') return store.discardDraft(input.id, input.revision);
	return store.sendDraft(input.id, input.revision);
}

function mapStoreError(cause: unknown): Response {
	if (cause instanceof PersonalMockStoreError && cause.kind === 'not-found')
		return error(404, 'not-found');
	if (cause instanceof PersonalMockStoreError && cause.kind === 'revision-conflict')
		return error(409, 'revision-conflict');
	throw cause;
}

function runStoreAction(run: () => unknown): Response {
	try {
		return Response.json(run(), { headers });
	} catch (cause) {
		return mapStoreError(cause);
	}
}

async function runAsyncStoreAction(run: () => Promise<unknown>): Promise<Response> {
	try {
		const value = await run();
		return value instanceof Response ? value : Response.json(value, { headers });
	} catch (cause) {
		return mapStoreError(cause);
	}
}
