// @harness-uid u_n6dmwj3gpk
import { readOverviewText } from '../../../api/tracker-overview/trackerOverviewBody';
import { hubHttpFailure } from '../../../api/[...path]/hub-api-controller/hubHttp';
import { MessagesServerFactory } from '../../../../lib/factories/MessagesServerFactory';
import type { OutgoingDraftDeps } from './serveOutgoingDrafts.types';

const path = '/api/outgoing-drafts';
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const error = (status: number, code: string) => Response.json({ error: code }, { status, headers });
/** Private to the owner. The Tracker grant and Access service credentials stay server-side. */
export async function serveOutgoingDrafts(request: Request, deps: OutgoingDraftDeps) {
	if (!isOutgoingDraftLocation(new URL(request.url), deps.ownerId)) return error(404, 'not-found');
	return new MessagesServerFactory(deps).serve(request, boundedBody);
}

function isOutgoingDraftLocation(url: URL, ownerId: OutgoingDraftDeps['ownerId']) {
	return url.pathname === path && !url.search && Boolean(ownerId);
}

function isJson(request: Request): boolean {
	return (
		request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() ===
		'application/json'
	);
}

async function boundedBody(request: Request) {
	if (!isJson(request)) return error(415, 'unsupported-media-type');
	try {
		return await readOverviewText(request, 96 * 1024);
	} catch (cause) {
		const response = hubHttpFailure(cause);
		response.headers.set('Cache-Control', headers['Cache-Control']);
		return response;
	}
}
