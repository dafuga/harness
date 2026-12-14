import { ZodError } from 'zod';
import { hubHttpFailure } from '../[...path]/hub-api-controller/hubHttp';
import { ringAccount } from '../sync/syncAccount';
import { readOverviewText } from '../tracker-overview/trackerOverviewInput';
import { FEEDBACK_MAX_BODY_BYTES, FEEDBACK_PATH, parseFeedbackInput } from './feedbackInput';
import type { FeedbackAttachmentSummary, FeedbackTrackerItem } from './feedbackInput.types';
import type { FeedbackDeps, FeedbackSession } from './feedbackPolicy.types';
import { queueFeedbackItem, storeFeedbackAttachment } from './feedbackStore';

const HEADERS = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const GATEWAY_FEEDBACK_PATH = '/sync/owner/feedback';
const ADMITTED_GATEWAY_STATUS = new Set([200, 201]);
const encoder = new TextEncoder();

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: HEADERS });
const error = (status: number, code: string) => json({ error: code }, status);

function isAllowedSession(session: FeedbackSession, deps: FeedbackDeps): boolean {
	if (session.kind !== 'browser' || session.resource !== 'projects') return false;
	const allowed = deps.allowedActorIds ?? (deps.ownerId ? [deps.ownerId] : []);
	return allowed.includes(session.actor.id);
}

function isJsonRequest(request: Request): boolean {
	return (
		request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() ===
		'application/json'
	);
}

function hex(value: ArrayBuffer): string {
	return [...new Uint8Array(value)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function sendToGateway(
	item: FeedbackTrackerItem,
	deps: FeedbackDeps & { gateway: NonNullable<FeedbackDeps['gateway']> }
): Promise<Response> {
	const body = JSON.stringify(item);
	const digest = hex(await crypto.subtle.digest('SHA-256', encoder.encode(body)));
	const key = await crypto.subtle.importKey(
		'raw',
		encoder.encode(deps.gateway.key),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const signed = await crypto.subtle.sign(
		'HMAC',
		key,
		encoder.encode(`POST\n${GATEWAY_FEEDBACK_PATH}\n${deps.now}\n${digest}`)
	);
	const fetcher = deps.fetcher ?? fetch;
	const response = await fetcher(new URL(GATEWAY_FEEDBACK_PATH, deps.gateway.origin), {
		method: 'POST',
		body,
		headers: {
			authorization: `TrackerHMAC ts=${deps.now},sig=${hex(signed)}`,
			'content-type': 'application/json',
			...(deps.gateway.access && {
				'CF-Access-Client-Id': deps.gateway.access.id,
				'CF-Access-Client-Secret': deps.gateway.access.secret
			})
		},
		redirect: 'error',
		signal: AbortSignal.timeout(18_000)
	});
	await response.body?.cancel();
	if (!ADMITTED_GATEWAY_STATUS.has(response.status)) return error(503, 'unavailable');
	return json({ ok: true, id: item.id, status: 'created', attachment: item.attachment }, 201);
}

function buildTrackerItem(params: {
	id: string;
	actorId: string;
	attachment: FeedbackAttachmentSummary;
	now: number;
	input: { note: string; path: string };
}): FeedbackTrackerItem {
	const { id, actorId, attachment, now, input } = params;
	const summary = input.note.split(/\r?\n/, 1)[0]?.slice(0, 80) ?? 'Hub feedback';
	return {
		id,
		kind: 'feedback',
		routeTo: 'cos',
		agentId: 'cos',
		agent: 'Chief of Staff',
		title: `Hub feedback (${input.path}): ${summary}`,
		note: input.note,
		path: input.path,
		attachment,
		submittedBy: actorId,
		createdAt: new Date(now).toISOString()
	};
}

async function submitFeedbackItem(
	request: Request,
	deps: FeedbackDeps,
	session: FeedbackSession
): Promise<Response> {
	if (!deps.bucket || (!deps.gateway && !deps.db)) return error(503, 'unavailable');
	const raw = JSON.parse(await readOverviewText(request, FEEDBACK_MAX_BODY_BYTES));
	const input = parseFeedbackInput(raw);
	const attachmentKeyOwner = deps.ownerId ?? session.actor.id;
	const attachment = await storeFeedbackAttachment(deps.bucket, attachmentKeyOwner, input);
	const id = deps.newId ? deps.newId() : crypto.randomUUID();
	const item = buildTrackerItem({
		id,
		actorId: session.actor.id,
		attachment,
		now: deps.now,
		input
	});
	if (deps.gateway) {
		return await sendToGateway(item, { ...deps, gateway: deps.gateway });
	}
	const queued = await queueFeedbackItem(deps.db as D1Database, session.actor.id, item, deps.now);
	if (!queued) return error(409, 'queue-full');
	await ringAccount(deps.accounts, session.actor.id, 'chat');
	return json({ ok: true, id, status: 'queued', attachment }, 202);
}

function isFeedbackRoute(request: Request, deps: FeedbackDeps): boolean {
	const url = new URL(request.url);
	const configured = Boolean(deps.ownerId || deps.allowedActorIds?.length);
	return configured && url.pathname === FEEDBACK_PATH && !url.search;
}

async function dispatchFeedback(request: Request, deps: FeedbackDeps): Promise<Response> {
	if (!isFeedbackRoute(request, deps)) return error(404, 'not-found');
	if (request.method !== 'POST') return error(405, 'method-not-allowed');
	const session = deps.sessions ? await deps.sessions.resolve(request) : null;
	if (!session) return error(401, 'session-required');
	if (!isAllowedSession(session, deps)) return error(403, 'forbidden');
	if (!isJsonRequest(request)) return error(415, 'unsupported-media-type');
	return await submitFeedbackItem(request, deps, session);
}

/**
 * Authenticated Hub feedback endpoint. Validates signed-in allowed Hub user, PNG screenshot
 * size/signature, and pathname-only route; stores private tracker attachment; routes one
 * item to Chief of Staff via supported authenticated Tracker integration.
 */
export async function serveFeedback(request: Request, deps: FeedbackDeps): Promise<Response> {
	try {
		return await dispatchFeedback(request, deps);
	} catch (cause) {
		if (cause instanceof ZodError || cause instanceof SyntaxError)
			return error(400, 'invalid-input');
		const response = hubHttpFailure(cause);
		response.headers.set('Cache-Control', HEADERS['Cache-Control']);
		response.headers.set('X-Content-Type-Options', HEADERS['X-Content-Type-Options']);
		return response;
	}
}
