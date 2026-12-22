import { readPage, readProjects, pageOperation, recordOperation } from './pageData';
import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { respond } from '@dafuga01/factory-runtime/modules/respond';
import { visualReview } from './homeVisualReview';
import { scheduleTarget } from '$reports/lib/projects-sessions/hub-home/homeChatInput';
import type {
	HomeAgent,
	HomeChatInput,
	HomeOpenAsk,
	OwnerHomeSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { Actor } from 'collaboration';
import { ZodError } from 'zod';
import { reviewScreenshotMax } from '../../../../../../src/utils/projects-sessions/trackerDeliveryReview';
import { hubHttpFailure } from '../[...path]/hub-api-controller/hubHttp';
import {
	readPlanDesign,
	readPlanDocument,
	uploadPlanDocument
} from '../../../lib/factories/PlansServerFactory';
import { reconcileHomeDocuments } from './homeDocumentStore';
import { readOverviewText } from '../tracker-overview/trackerOverviewInput';
import { chatId, chatInput, chatOutcome, controlledChange, parseHomePayload } from './homePayload';
import { changeControlled, readControlled, readPublishedHome, storeHome } from './homeStore';
import { chatReceipt, claimChat, finishChat, queueChat } from './homeChatStore';
import { ringAccount } from '../sync/syncAccount';
import type { HomeDeps } from './homePolicy.types';
const root = '/api/hub-home';
const chat = root + '/chat';
const agentsPath = root + '/agents';
const documentPath = root + '/doc';
const designPath = root + '/design';
/** The owner in a browser, or in the Mac app with project scope. Anyone else learns nothing. */
const access = checkAccess({
	who: 'owner',
	allow: [{ kind: 'browser' }, { kind: 'native', resource: 'projects' }]
});
const { json, refuse } = respond({ refusals: { hidden: [404, 'not-found'] } });
// Up to 65 plans with four 24 KiB stage artifacts, plus the existing Home snapshot.
const maxHomeBytes = 8 * 1024 * 1024;
const unreadable = { granted: false, snapshot: null };
export async function serveHubHome(request: Request, deps: HomeDeps): Promise<Response> {
	const url = new URL(request.url);
	const read = url.pathname === root && request.method === 'GET';
	try {
		if (url.pathname === root && url.searchParams.has('collection'))
			return (await recordOperation(request, deps)) ?? refuse('hidden');
		if (url.pathname === root && url.searchParams.has('operation')) {
			return (await pageOperation(request, deps)) ?? refuse('hidden');
		}
		const projectRead = read && url.searchParams.has('resource');
		const session =
			projectRead || deps.ownerId?.trim() ? await deps.sessions?.resolve(request) : null;
		if (projectRead) {
			if (session?.kind !== 'browser' || !session.actor?.id) return refuse('hidden');
			const response = await readProjects(request, session.actor, deps);
			if (!response) return refuse('hidden');
			response.headers.set('Cache-Control', 'private, no-store');
			return response;
		}
		const decision = access(session, deps.ownerId);
		// A signed-in owner with the wrong kind of session is hidden even from the plain read.
		if (!session || (!decision.allowed && decision.reason !== 'wrong-scope'))
			return read ? json(unreadable) : refuse('hidden');
		if (!decision.allowed) return refuse('hidden');
		return await dispatchHome(request, url, deps, session);
	} catch (cause) {
		if (cause instanceof ZodError || cause instanceof SyntaxError)
			return json({ error: 'invalid-input' }, 400);
		const response = hubHttpFailure(cause);
		response.headers.set('Cache-Control', 'private, no-store');
		return response;
	}
}

async function dispatchHome(
	request: Request,
	url: URL,
	deps: HomeDeps,
	owner: { actor: Actor; kind: string }
) {
	const actor = owner.actor.id;
	const native = owner.kind === 'native';
	if (url.pathname === root && url.search === '?visual-review')
		return visualReview(request, deps, actor, native);
	if (url.pathname === designPath && request.method === 'GET') {
		const found = await readPlanDesign(url, deps, owner.actor);
		return json(found.body, found.status);
	}
	if (native) return await nativeHome(request, url, deps, actor);
	return browserHome(request, url, deps, owner.actor);
}

async function browserHome(request: Request, url: URL, deps: HomeDeps, actor: Actor) {
	if (url.pathname === root && request.method === 'GET')
		return await browserSnapshot(url, deps, actor.id);
	if (url.pathname === chat) return await browserChat(request, url, deps, actor.id);
	if (url.pathname === documentPath && request.method === 'GET') {
		const found = await readPlanDocument(url, deps, actor);
		return json(found.body, found.status);
	}
	if (url.pathname === agentsPath) return await browserAgents(request, url, deps, actor.id);
	return json({ error: 'not-found' }, 404);
}

async function browserSnapshot(url: URL, deps: HomeDeps, actor: string) {
	const parameters = [...url.searchParams.entries()];
	if (
		parameters.length &&
		(parameters.length !== 1 || parameters[0]![0] !== 'page' || !parameters[0]![1])
	)
		return json({ error: 'not-found' }, 404);
	const page = parameters[0]?.[1] ?? 'home';
	const result = await readPage(page, actor, deps);
	if (!result) return json(unreadable);
	const fields = result.access.read;
	return json({
		granted: true,
		actorId: actor,
		snapshot: result.data,
		...(parameters.length ? { page, fields } : {}),
		controlled:
			deps.bucket && fields.includes('agents') ? await readControlled(deps.bucket, actor) : [],
		...(deps.accounts && { live: true }),
		...(deps.outgoingDrafts && { outgoingDrafts: true })
	});
}

async function nativeHome(
	request: Request,
	url: URL,
	deps: HomeDeps,
	actor: string
): Promise<Response> {
	if (url.search || request.method !== 'PUT') return json({ error: 'not-found' }, 404);
	if (!deps.db || !deps.bucket) return json({ error: 'unavailable' }, 503);
	if (url.pathname === documentPath) {
		const stored = await uploadPlanDocument(request, url, deps, actor);
		return json(stored.body, stored.status);
	}
	const body: unknown = JSON.parse(
		await readOverviewText(request, url.pathname === root ? maxHomeBytes : 8192)
	);
	if (url.pathname === root) {
		const snapshot = parseHomePayload(body);
		await storeHome(deps.bucket, actor, snapshot, deps.now);
		const wantDocs = await reconcileHomeDocuments(deps.bucket, actor, snapshot);
		await ringAccount(deps.accounts, actor, 'home');
		return json({
			messages: await claimChat(deps.db, actor, deps.now),
			...(wantDocs.length && { wantDocs })
		});
	}
	if (url.pathname !== chat) return json({ error: 'not-found' }, 404);
	await finishChat(deps.db, actor, chatOutcome.parse(body));
	return json({ ok: true });
}

async function browserChat(
	request: Request,
	url: URL,
	deps: HomeDeps,
	actor: string
): Promise<Response> {
	if (!deps.db || !deps.bucket) return json({ error: 'unavailable' }, 503);
	if (request.method === 'GET') {
		const id = chatId.parse(url.searchParams.get('id'));
		return json((await chatReceipt(deps.db, actor, id, deps.now)) ?? { id, status: 'unconfirmed' });
	}
	if (request.method !== 'POST' || url.search) return json({ error: 'not-found' }, 404);
	return await postChat(request, deps, actor);
}

/** Daniel adds or removes a session he controls himself; only those are listed under Agents. */
async function browserAgents(
	request: Request,
	url: URL,
	deps: HomeDeps,
	actor: string
): Promise<Response> {
	const add = request.method === 'POST';
	if (!deps.bucket) return json({ error: 'unavailable' }, 503);
	if ((!add && request.method !== 'DELETE') || url.search) return json({ error: 'not-found' }, 404);
	const change = controlledChange.parse(JSON.parse(await readOverviewText(request, 1024)));
	const controlled = await changeControlled(deps.bucket, actor, { id: change.id, add });
	if (!controlled) return json({ error: 'too-many' }, 409);
	await ringAccount(deps.accounts, actor, 'home');
	return json({ controlled });
}

async function postChat(request: Request, deps: HomeDeps, actor: string) {
	if (!deps.db || !deps.bucket) return json({ error: 'unavailable' }, 503);
	const message = chatInput.parse(
		JSON.parse(await readOverviewText(request, 8192 + reviewScreenshotMax))
	);
	const snapshot = await readPublishedHome(deps.bucket, actor, deps.now);
	if (!snapshot || !matchesHome(message, snapshot))
		return json({ id: message.id, status: 'refused' });
	const receipt = await queueChat(deps.db, actor, message, deps.now);
	if (receipt?.status === 'queued') await ringAccount(deps.accounts, actor, 'chat');
	return json(
		receipt ?? { id: message.id, status: 'refused' },
		receipt?.status === 'queued' ? 202 : 200
	);
}
function matchesHome(message: HomeChatInput, snapshot: OwnerHomeSnapshot) {
	return scheduleTarget(snapshot, message) ?? matchesCurrentItem(message, snapshot);
}

function matchesCurrentItem(message: HomeChatInput, snapshot: OwnerHomeSnapshot) {
	if (message.taskVersion || message.kind === 'task-create') return false; // Requires a direct, live Tracker connection.
	const agent = snapshot.agents.find((entry) => entry.id === message.agentId);
	if (message.kind === 'message') return matchesMessageTarget(message, agent);
	if (message.kind === 'note') return agent?.itemId === message.itemId;
	const ask = answerTarget(message, snapshot.openAsks, agent);
	if (!ask || ask.question !== message.question) return false;
	return message.option === undefined || matchesChosenOption(message, ask);
}

function answerTarget(message: HomeChatInput, asks?: HomeOpenAsk[], agent?: HomeAgent) {
	if (asks)
		return asks.find(
			(entry) => entry.agentId === message.agentId && entry.itemId === message.itemId
		);
	return agent?.itemId === message.itemId ? agent : undefined;
}

/** Chief of Staff is always reachable; a session message names the live run it was shown. */
function matchesMessageTarget(message: HomeChatInput, agent: HomeAgent | undefined) {
	if (message.agentId === 'cos') return true;
	return Boolean(agent?.runId) && agent?.itemId === message.itemId && agent.runId === message.runId;
}

function matchesChosenOption(message: HomeChatInput, ask: HomeAgent | HomeOpenAsk) {
	const chosen = ask.options?.[(message.option ?? 0) - 1];
	if (!chosen || message.text !== chosen.label) return false;
	return !ask.confirm || message.confirmed === true;
}
