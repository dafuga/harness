// @harness-uid u_g7kdpz7bel
import { readItemBody } from './trackerLocalItemMutation';
import { trackerResponse } from './trackerLocalResponse';
import type { TrackerWatchService } from '../TrackerWatchService';
import type { TrackerWatchAddInput } from '../TrackerWatchService.types';
import type { InboundWatchEvent } from '../../../adapters/projects-sessions/MockInboundWatchAdapter.types';
import type {
	TrackerWatchFilter,
	TrackerWatchState
} from '../../../repositories/projects-sessions/TrackerWatchRepository.types';
import type { TrackerWatchChannel } from '../../../utils/projects-sessions/redactInboundWatchSummary.types';

const WATCH_BODY_LIMIT = 131_072;

function queryParam(url: URL, name: string): string | undefined {
	const value = url.searchParams.get(name);
	return value && value.length > 0 ? value : undefined;
}

const VALID_CHANNELS = new Set<string>(['gmail', 'messenger', 'github', 'slack', 'telegram']);
const VALID_STATES = new Set<string>(['active', 'triggered', 'paused', 'cancelled']);

function listWatches(url: URL, watches: TrackerWatchService): Response {
	const channel = queryParam(url, 'channel');
	if (channel && !VALID_CHANNELS.has(channel))
		return trackerResponse(400, { error: `invalid watch channel: ${channel}` });
	const state = queryParam(url, 'state');
	if (state && !VALID_STATES.has(state))
		return trackerResponse(400, { error: `invalid watch state: ${state}` });
	const filter: TrackerWatchFilter = {
		itemId: queryParam(url, 'item'),
		channel: channel as TrackerWatchChannel | undefined,
		state: state as TrackerWatchState | undefined
	};
	return trackerResponse(200, watches.list(filter));
}

async function postWatchRoute(
	request: Request,
	parts: string[],
	watches: TrackerWatchService
): Promise<Response | undefined> {
	if (parts.length === 1) {
		const body = (await readItemBody(request, WATCH_BODY_LIMIT)) as unknown as TrackerWatchAddInput;
		request.signal.throwIfAborted();
		return trackerResponse(201, watches.add(body));
	}
	if (parts.length === 3 && parts[2] === 'test-event') {
		const body = (await readItemBody(request, WATCH_BODY_LIMIT)) as unknown as InboundWatchEvent;
		request.signal.throwIfAborted();
		return trackerResponse(200, watches.applyEvent(parts[1], body));
	}
	return undefined;
}

function listWatchAccounts(url: URL, watches: TrackerWatchService): Response {
	const channel = queryParam(url, 'channel');
	if (channel && !VALID_CHANNELS.has(channel))
		return trackerResponse(400, { error: `invalid watch channel: ${channel}` });
	return trackerResponse(200, watches.accounts(channel as TrackerWatchChannel | undefined));
}

function getWatchRoute(
	request: Request,
	parts: string[],
	watches: TrackerWatchService
): Response | undefined {
	if (parts.length === 1) return listWatches(new URL(request.url), watches);
	if (parts.length === 2 && parts[1] === 'accounts')
		return listWatchAccounts(new URL(request.url), watches);
	return undefined;
}

/** Handles /watches Local API routes (list, accounts, create, cancel, and mock test-event). */
export async function trackerWatchEndpoint(
	request: Request,
	parts: string[],
	watches?: TrackerWatchService
): Promise<Response> {
	if (!watches) return trackerResponse(503, { error: 'inbound watches unavailable' });
	if (request.method === 'GET') {
		const found = getWatchRoute(request, parts, watches);
		if (found) return found;
	}
	if (request.method === 'DELETE' && parts.length === 2)
		return trackerResponse(200, watches.remove(parts[1]));
	if (request.method === 'POST') {
		const posted = await postWatchRoute(request, parts, watches);
		if (posted) return posted;
	}
	return trackerResponse(404, { error: `no route ${request.method} /${parts.join('/')}` });
}
