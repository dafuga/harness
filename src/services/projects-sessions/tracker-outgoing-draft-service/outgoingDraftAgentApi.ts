// @harness-uid u_4usb4rrlje
import type { TrackerOutgoingDraft } from '../../../repositories/projects-sessions/TrackerOutgoingDraftRepository.types';
import { trackerItemError } from '../../../utils/projects-sessions/trackerItemError';
import type { TrackerOutgoingDraftService } from '../TrackerOutgoingDraftService';
import type { OutgoingDraftAgentRequest } from '../TrackerOutgoingDraftService.types';
import { trackerFailureResponse } from '../tracker-local-api-service/trackerLocalResponse';

export const outgoingDraftPath = '/outgoing-drafts';
export const outgoingDraftSyncPath = '/sync' + outgoingDraftPath;
export const outgoingDraftBodyLimit = 96 * 1024;

export function outgoingDraftSubPath(path: string, base: string): string | undefined {
	if (path === base) return '';
	if (path.startsWith(`${base}/`)) return path.slice(base.length);
	return undefined;
}

/** Fleet callers get creation, readback and discard of their own drafts. No fleet route sends a message. */
export function outgoingDraftAgentApi(
	service: TrackerOutgoingDraftService,
	{ method, subPath = '', payload }: OutgoingDraftAgentRequest,
	peer: string
): Response {
	try {
		if (!/^[a-zA-Z0-9._-]{1,100}$/.test(peer)) throw trackerItemError('invalid draft source', 403);
		const actor = { kind: 'agent' as const, by: peer };
		const headers = { 'cache-control': 'private, no-store' };
		return routeAgentDraft(service, { method, subPath, payload }, actor, headers);
	} catch (error) {
		return trackerFailureResponse(error);
	}
}

function routeAgentDraft(
	service: TrackerOutgoingDraftService,
	{ method, subPath = '', payload }: OutgoingDraftAgentRequest,
	actor: { kind: 'agent'; by: string },
	headers: Record<string, string>
): Response {
	if (subPath === '') {
		if (method === 'GET') return Response.json(service.list(actor).map(summary), { headers });
		if (method === 'POST')
			return Response.json(summary(service.create(payload, actor)), { status: 201, headers });
		return Response.json({ error: 'method not allowed' }, { status: 405, headers });
	}
	const showMatch = /^\/([^/]+)$/.exec(subPath);
	if (showMatch) {
		if (method !== 'GET')
			return Response.json({ error: 'method not allowed' }, { status: 405, headers });
		return Response.json(detail(service.show(decodeSegment(showMatch[1]), actor)), { headers });
	}
	const discardMatch = /^\/([^/]+)\/discard$/.exec(subPath);
	if (discardMatch) {
		if (method !== 'POST')
			return Response.json({ error: 'method not allowed' }, { status: 405, headers });
		return Response.json(summary(service.withdraw(decodeSegment(discardMatch[1]), actor)), {
			headers
		});
	}
	return Response.json({ error: 'not found' }, { status: 404, headers });
}

function decodeSegment(segment: string): string {
	try {
		return decodeURIComponent(segment);
	} catch {
		throw trackerItemError('invalid draft id');
	}
}

function summary({ id, itemId, message, status, delivery, revision }: TrackerOutgoingDraft) {
	return { id, itemId, channel: message.channel, status, delivery, revision };
}

function detail({
	id,
	itemId,
	by,
	at,
	status,
	delivery,
	revision,
	updatedBy,
	updatedAt,
	message,
	receipt
}: TrackerOutgoingDraft) {
	return { id, itemId, by, at, status, delivery, revision, updatedBy, updatedAt, message, receipt };
}
