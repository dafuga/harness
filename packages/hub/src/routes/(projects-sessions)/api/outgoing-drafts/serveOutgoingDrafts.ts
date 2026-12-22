// @harness-uid u_n6dmwj3gpk
import { respond } from '@dafuga01/factory-runtime/modules/respond';
import { readOverviewText } from '../../../api/tracker-overview/trackerOverviewBody';
import { hubHttpFailure } from '../../../api/[...path]/hub-api-controller/hubHttp';
import { MessagesServerFactory } from '../../../../lib/factories/MessagesServerFactory';
import type { OutgoingDraftDeps } from './serveOutgoingDrafts.types';

const path = '/api/outgoing-drafts';
const { json } = respond({ refusals: {} });
const error = (status: number, code: string) => json({ error: code }, status);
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
		response.headers.set('Cache-Control', 'private, no-store');
		return response;
	}
}
