// @harness-uid u_bl6xl2h4a3
import { composeAgentChannels } from './composeAgentChannels';
import type { TrackerNativeRuntimeOptions } from '../TrackerNativeRuntimeService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { TrackerSyncAuthService } from '../../networking-security/TrackerSyncAuthService';
import { readItemBody } from '../tracker-local-api-service/trackerLocalItemMutation';
import { trackerFailureResponse } from '../tracker-local-api-service/trackerLocalResponse';
import {
	outgoingDraftAgentApi,
	outgoingDraftBodyLimit,
	outgoingDraftPath,
	outgoingDraftSubPath,
	outgoingDraftSyncPath
} from '../tracker-outgoing-draft-service/outgoingDraftAgentApi';

export function composeOutgoingDrafts(
	store: TrackerPersistenceService,
	options: TrackerNativeRuntimeOptions
) {
	const { service, channels, management } = composeAgentChannels(store, options);
	const link = options.links?.find(({ link }) => (link ?? 'hub') === 'hub');
	const route = async (request: Request) => {
		const url = new URL(request.url);
		const subPath = outgoingDraftSubPath(url.pathname, outgoingDraftPath);
		if (
			subPath === undefined ||
			url.search ||
			(request.method !== 'GET' && request.method !== 'POST')
		)
			return Response.json({ error: 'unsupported draft request' }, { status: 405 });
		try {
			const body =
				request.method === 'POST' && subPath === ''
					? await readItemBody(request, outgoingDraftBodyLimit)
					: undefined;
			request.signal.throwIfAborted();
			return service
				? outgoingDraftAgentApi(
						service,
						{ method: request.method, subPath, payload: body },
						store.node
					)
				: await relayDraftRequest(store, request, { link, subPath, body });
		} catch (error) {
			return trackerFailureResponse(error);
		}
	};
	return { service, route, channels, management };
}

async function relayDraftRequest(
	store: TrackerPersistenceService,
	request: Request,
	{
		link,
		subPath,
		body
	}: {
		link?: NonNullable<TrackerNativeRuntimeOptions['links']>[number];
		subPath: string;
		body?: object;
	}
) {
	if (!link) return Response.json({ error: 'draft hub unavailable' }, { status: 503 });
	const outgoing = {
		method: request.method as 'GET' | 'POST',
		pathAndQuery: outgoingDraftSyncPath + subPath,
		body: body === undefined ? undefined : JSON.stringify(body)
	};
	const auth = new TrackerSyncAuthService(link.secret);
	const data = await link.transport(
		{
			...outgoing,
			headers: {
				authorization: auth.authorizationHeader(outgoing),
				'content-type': 'application/json',
				'x-tracker-node': store.node
			},
			timeoutMs: 6000
		},
		request.signal
	);
	return Response.json(data, {
		status: request.method === 'POST' && subPath === '' ? 201 : 200,
		headers: { 'cache-control': 'private, no-store' }
	});
}
