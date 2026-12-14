import type {
	HomeAgent,
	HomeChatInput,
	HomeOpenAsk,
	HomeReminder,
	OwnerHomeSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { Actor } from 'collaboration';
import { ZodError } from 'zod';
import { reviewScreenshotMax } from '../../../../../../src/utils/projects-sessions/trackerDeliveryReview';
import { hubHttpFailure } from '../[...path]/hub-api-controller/hubHttp';
import { browseHomeDocument, uploadHomeDocument } from './homeDocumentPolicy';
import { browseHomeDesign } from './homeDesignPolicy';
import { reconcileHomeDocuments } from './homeDocumentStore';
import { readOverviewText } from '../tracker-overview/trackerOverviewInput';
import { askIdentityKey } from '$reports/lib/projects-sessions/hub-home/homeChatInput';
import { chatId, chatInput, chatOutcome, controlledChange, parseHomePayload } from './homePayload';
import {
	changeControlled,
	readControlled,
	readHomeSnapshot,
	readPublishedHome,
	storeHome
} from './homeStore';
import { chatReceipt, claimChat, finishChat, queueChat } from './homeChatStore';
import { ringAccount } from '../sync/syncAccount';
import type { HomeDeps } from './homePolicy.types';
const root = '/api/hub-home';
const chat = root + '/chat';
const agentsPath = root + '/agents';
const documentPath = root + '/doc';
const designPath = root + '/design';
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const json = (body: unknown, status = 200, extraHeaders?: Record<string, string>) =>
	Response.json(body, { status, headers: extraHeaders ? { ...headers, ...extraHeaders } : headers });
// Up to 65 plans with four 24 KiB stage artifacts, plus the existing Home snapshot.
const maxHomeBytes = 8 * 1024 * 1024;
const unreadable = { granted: false, snapshot: null };
async function verifiedOwner(request: Request, deps: HomeDeps) {
	if (!deps.ownerId || !deps.sessions) return null;
	const session = await deps.sessions.resolve(request);
	return session?.actor.id === deps.ownerId ? session : null;
}
export async function serveHubHome(request: Request, deps: HomeDeps): Promise<Response> {
	const url = new URL(request.url);
	const read = url.pathname === root && request.method === 'GET';
	try {
		const owner = await verifiedOwner(request, deps);
		if (!owner) return read ? json(unreadable) : json({ error: 'not-found' }, 404);
		return await dispatchHome(request, url, deps, owner);
	} catch (cause) {
		if (cause instanceof ZodError || cause instanceof SyntaxError)
			return json({ error: 'invalid-input' }, 400);
		const response = hubHttpFailure(cause);
		response.headers.set('Cache-Control', headers['Cache-Control']);
		return response;
	}
}

async function dispatchHome(
	request: Request,
	url: URL,
	deps: HomeDeps,
	owner: { actor: Actor; kind: string; resource: string }
) {
	const actor = owner.actor.id;
	const native = owner.kind === 'native' && owner.resource === 'projects';
	if (
		url.pathname === designPath &&
		request.method === 'GET' &&
		(native || owner.kind === 'browser')
	) {
		const found = await browseHomeDesign(url, deps, owner.actor);
		return json(found.body, found.status);
	}
	if (native) return await nativeHome(request, url, deps, actor);
	if (owner.kind === 'browser') return await browserHome(request, url, deps, owner.actor);
	return json({ error: 'not-found' }, 404);
}

async function browserHome(request: Request, url: URL, deps: HomeDeps, actor: Actor) {
	if (url.pathname === root && request.method === 'GET')
		return await browserSnapshot(url, deps, actor.id);
	if (url.pathname === chat) return await browserChat(request, url, deps, actor.id);
	if (url.pathname === documentPath && request.method === 'GET') {
		const found = await browseHomeDocument(url, deps, actor);
		return json(found.body, found.status);
	}
	if (url.pathname === agentsPath) return await browserAgents(request, url, deps, actor.id);
	return json({ error: 'not-found' }, 404);
}

async function browserSnapshot(url: URL, deps: HomeDeps, actor: string) {
	if (url.search) return json({ error: 'not-found' }, 404);
	return json({
		granted: true,
		actorId: actor,
		snapshot: deps.bucket ? await readHomeSnapshot(deps.bucket, actor, deps.now) : null,
		controlled: deps.bucket ? await readControlled(deps.bucket, actor) : [],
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
		const stored = await uploadHomeDocument(request, deps, actor);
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

function answerHeaders(outcome?: string, message?: string): Record<string, string> | undefined {
	if (!outcome) return undefined;
	return {
		'X-Harness-Answer-Outcome': outcome,
		...(message && { 'X-Harness-Answer-Message': message })
	};
}

async function postChat(request: Request, deps: HomeDeps, actor: string) {
	if (!deps.db || !deps.bucket) return json({ error: 'unavailable' }, 503);
	const message = chatInput.parse(
		JSON.parse(await readOverviewText(request, 8192 + reviewScreenshotMax))
	);
	const snapshot = await readPublishedHome(deps.bucket, actor, deps.now);
	if (!snapshot) {
		return json(
			{ id: message.id, status: 'refused' },
			200,
			message.kind === 'answer' ? answerHeaders('question-closed', 'No active Home snapshot.') : undefined
		);
	}
	const match = evaluateHomeMatch(message, snapshot);
	if (!match.ok) {
		return json(
			{ id: message.id, status: 'refused' },
			200,
			message.kind === 'answer' ? answerHeaders(match.reason, match.message) : undefined
		);
	}
	const receipt = await queueChat(deps.db, actor, message, deps.now, match.askKey);
	if (receipt?.status === 'queued') await ringAccount(deps.accounts, actor, 'chat');
	if (!receipt) {
		return json(
			{ id: message.id, status: 'refused' },
			200,
			message.kind === 'answer'
				? answerHeaders('already-answered', 'This question was already answered.')
				: undefined
		);
	}
	const outcome =
		message.kind === 'answer'
			? receipt.status === 'queued'
				? 'stored'
				: receipt.status === 'sent'
					? 'already-answered'
					: 'refused'
			: undefined;
	return json(receipt, receipt.status === 'queued' ? 202 : 200, answerHeaders(outcome));
}

type MatchResult = { ok: true; askKey?: string } | { ok: false; reason?: string; message?: string };

function evaluateHomeMatch(message: HomeChatInput, snapshot: OwnerHomeSnapshot): MatchResult {
	if (message.armed) {
		return matchesListedReminder(message, snapshot.reminders) ? { ok: true } : { ok: false };
	}
	return evaluateCurrentItem(message, snapshot);
}

/** A reminder tap must name a listed reminder at the time it is still armed for. */
function matchesListedReminder(message: HomeChatInput, reminders: HomeReminder[] = []) {
	return reminders.some((entry) => entry.itemId === message.itemId && entry.at === message.armed);
}

function evaluateCurrentItem(message: HomeChatInput, snapshot: OwnerHomeSnapshot): MatchResult {
	const agent = snapshot.agents.find((entry) => entry.id === message.agentId);
	if (message.kind === 'message') return matchesMessageTarget(message, agent) ? { ok: true } : { ok: false };
	if (message.kind === 'note') return agent?.itemId === message.itemId ? { ok: true } : { ok: false };
	const ask = answerTarget(message, snapshot.openAsks, agent);
	if (!ask) return { ok: false, reason: 'question-closed', message: 'This question is no longer open.' };
	if (ask.question !== message.question) {
		return { ok: false, reason: 'question-changed', message: 'This question has changed.' };
	}
	if (ask.confirm && message.confirmed !== true) {
		return { ok: false, reason: 'confirm-required', message: 'Confirmation is required before sending this answer.' };
	}
	if (message.option !== undefined && !matchesChosenOption(message, ask)) {
		return { ok: false, reason: 'invalid-option', message: 'The selected option is not valid for this question.' };
	}
	const askKey = askIdentityKey({
		agentId: message.agentId,
		itemId: message.itemId,
		question: ask.question,
		since: ask.since,
		options: ask.options
	});
	return { ok: true, askKey };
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

/** A tap must name a real option of the open ask, and a deploy, money or secret ask must be confirmed. */
function matchesChosenOption(message: HomeChatInput, ask: HomeAgent | HomeOpenAsk) {
	const chosen = ask.options?.[(message.option ?? 0) - 1];
	if (!chosen || message.text !== chosen.label) return false;
	return !ask.confirm || message.confirmed === true;
}
