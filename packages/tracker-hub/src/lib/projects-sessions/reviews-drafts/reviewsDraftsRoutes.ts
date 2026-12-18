import type { OutgoingDraft } from './outgoingDraft.types';
import { OutgoingDraftError } from './OutgoingDraftError';
import type { OutgoingDraftJob } from './OutgoingDraftJob';
import { publishApprovedAsks } from './reviewedAsksJob';
import type { ReviewedAsksDeps, ReviewedAsksTickResult } from './reviewedAsksJob.types';
import type { OwnerDraftAction } from './reviewsDraftsRoutes.types';

export const OUTGOING_DRAFT_SYNC_PATH = '/sync/outgoing-drafts';
export const OUTGOING_DRAFT_OWNER_PATH = '/sync/owner/outgoing-drafts';
export const OUTGOING_DRAFT_BODY_LIMIT = 96 * 1024;

const NO_STORE = { 'cache-control': 'private, no-store' };
const PEER_RE = /^[a-zA-Z0-9._-]{1,100}$/;
const OWNER_ACTOR = { kind: 'owner' as const, by: 'Daniel' };

/** Route adapter for fleet/agent callers on /sync/outgoing-drafts*. Never sends messages. */
export async function handleAgentDraftRoute(
	job: OutgoingDraftJob,
	request: { method: string; path: string; body: string },
	peer: string
): Promise<Response | undefined> {
	const subPath = extractSubPath(request.path, OUTGOING_DRAFT_SYNC_PATH);
	if (subPath === undefined) return undefined;
	try {
		if (!PEER_RE.test(peer)) throw new OutgoingDraftError('invalid draft source', 403);
		if (new TextEncoder().encode(request.body).byteLength > OUTGOING_DRAFT_BODY_LIMIT) {
			return jsonResponse(413, { error: 'body too large' });
		}
		return await dispatchAgentDraft(
			job,
			{ method: request.method, subPath, body: request.body },
			{ kind: 'agent', by: peer }
		);
	} catch (error) {
		return draftErrorResponse(error);
	}
}

/** Route adapter for owner-authenticated callers on /sync/owner/outgoing-drafts. */
export async function handleOwnerDraftRoute(
	job: OutgoingDraftJob,
	request: { method: string; path: string; body: string; ownerVerified: boolean }
): Promise<Response | undefined> {
	if (request.path !== OUTGOING_DRAFT_OWNER_PATH) return undefined;
	if (!request.ownerVerified) return jsonResponse(403, { error: 'owner approval required' });
	try {
		if (request.method === 'GET') return jsonResponse(200, job.reviewQueue());
		if (request.method !== 'POST') return jsonResponse(405, { error: 'method not allowed' });
		const action = parseOwnerAction(request.body);
		return jsonResponse(200, await applyOwnerAction(job, action));
	} catch (error) {
		return draftErrorResponse(error);
	}
}

/** Durable Object alarm/tick hook for publishing approved asks across Lisbon quiet hours. */
export function runReviewedAsksTick(deps: ReviewedAsksDeps): ReviewedAsksTickResult {
	return publishApprovedAsks(deps);
}

async function dispatchAgentDraft(
	job: OutgoingDraftJob,
	req: { method: string; subPath: string; body: string },
	actor: { kind: 'agent'; by: string }
): Promise<Response> {
	const { method, subPath, body } = req;
	if (subPath === '') {
		if (method === 'GET') return jsonResponse(200, job.list(actor).map(draftSummary));
		if (method === 'POST') {
			const payload = parseJson(body, 'invalid JSON body');
			return jsonResponse(201, draftSummary(await job.create(payload, actor)));
		}
		return jsonResponse(405, { error: 'method not allowed' });
	}
	const showMatch = /^\/([^/]+)$/.exec(subPath);
	if (showMatch) {
		if (method !== 'GET') return jsonResponse(405, { error: 'method not allowed' });
		return jsonResponse(200, job.show(decodeSegment(showMatch[1]), actor));
	}
	const discardMatch = /^\/([^/]+)\/discard$/.exec(subPath);
	if (discardMatch) {
		if (method !== 'POST') return jsonResponse(405, { error: 'method not allowed' });
		return jsonResponse(200, draftSummary(job.withdraw(decodeSegment(discardMatch[1]), actor)));
	}
	return jsonResponse(404, { error: 'not found' });
}

function parseOwnerAction(body: string): OwnerDraftAction {
	const raw = parseJson(body, 'invalid draft action');
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
		throw new OutgoingDraftError('invalid draft action');
	}
	const obj = raw as Record<string, unknown>;
	if (typeof obj.id !== 'string' || typeof obj.revision !== 'number') {
		throw new OutgoingDraftError('invalid draft action');
	}
	if (obj.action === 'edit') {
		return { action: 'edit', id: obj.id, revision: obj.revision, message: obj.message };
	}
	if (obj.action === 'discard') return { action: 'discard', id: obj.id, revision: obj.revision };
	if (obj.action === 'send') {
		const expectedSha256 = typeof obj.expectedSha256 === 'string' ? obj.expectedSha256 : undefined;
		return { action: 'send', id: obj.id, revision: obj.revision, expectedSha256 };
	}
	throw new OutgoingDraftError('invalid draft action');
}

function applyOwnerAction(job: OutgoingDraftJob, action: OwnerDraftAction) {
	const version = { id: action.id, revision: action.revision };
	if (action.action === 'edit') return job.edit(version, action.message, OWNER_ACTOR);
	if (action.action === 'discard') return job.discard(version, OWNER_ACTOR);
	return job.send(version, OWNER_ACTOR, { expectedSha256: action.expectedSha256 });
}

function extractSubPath(path: string, base: string): string | undefined {
	if (path === base) return '';
	if (path.startsWith(`${base}/`)) return path.slice(base.length);
	return undefined;
}

function decodeSegment(segment: string): string {
	try {
		return decodeURIComponent(segment);
	} catch {
		throw new OutgoingDraftError('invalid draft id');
	}
}

function parseJson(body: string, errorMessage: string): unknown {
	try {
		return JSON.parse(body);
	} catch {
		throw new OutgoingDraftError(errorMessage, 400);
	}
}

function draftSummary({
	id,
	itemId,
	message,
	status,
	delivery,
	revision,
	approvedSha256
}: OutgoingDraft) {
	return { id, itemId, channel: message.channel, status, delivery, revision, approvedSha256 };
}

function draftErrorResponse(error: unknown): Response {
	if (error instanceof OutgoingDraftError) {
		return jsonResponse(error.status, { error: error.message });
	}
	return jsonResponse(500, { error: 'internal error' });
}

function jsonResponse(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json', ...NO_STORE }
	});
}
