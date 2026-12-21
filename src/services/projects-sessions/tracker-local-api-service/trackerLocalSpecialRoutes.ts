// @harness-uid u_g7kdpz7bel
import { trackerHostWorkEndpoint } from './trackerHostWorkEndpoint';
import { trackerJobResponse } from './trackerLocalJobResponse';
import { trackerWatchEndpoint } from './trackerWatchEndpoint';
import { trackerDefaultBranchEndpoint } from './trackerDefaultBranchFailure';
import { trackerMessageEndpoint } from './trackerLocalMessages';
import { trackerChatSessionEndpoint } from './trackerLocalChatSessions';
import { trackerResponse } from './trackerLocalResponse';
import { readChiefReviews } from './readTrackerChiefReviews';
import { readActor } from './trackerLocalActor';
import { trackerRejectItem } from './trackerLocalRejection';
import { isTrackerAlert, trackerAlertResponse } from './trackerLocalAlert';
import { trackerInboxItem } from './trackerLocalInbox';
import { writeTrackerPlanning } from './trackerLocalPlanning';
import type { TrackerLocalApiDependencies } from '../TrackerLocalApiService.types';

export function trackerSpecialResponse(
	request: Request,
	parts: string[],
	dependencies: TrackerLocalApiDependencies
) {
	if (parts.length === 1 && parts[0] === 'host-work' && dependencies.options.machines)
		return trackerHostWorkEndpoint(request, dependencies.options.machines);
	if (request.method === 'GET' && parts[0] === 'review' && parts.length <= 2)
		return Promise.resolve(readChiefReviews(dependencies, parts[1], readActor(request.headers)));
	if (parts[0] === 'jobs') return trackerJobResponse(request, parts, dependencies);
	if (isTrackerAlert(request, parts)) return trackerAlertResponse(request, parts[1], dependencies);
	if (parts[0] === 'messages')
		return trackerMessageEndpoint(request, parts, {
			...dependencies,
			actor: readActor(request.headers)
		}).then((result) =>
			result
				? trackerResponse(result.status, result.body)
				: trackerResponse(404, { error: `no route ${request.method} /${parts.join('/')}` })
		);
	return trackerExtraResponse(request, parts, dependencies);
}

function trackerExtraResponse(
	request: Request,
	parts: string[],
	dependencies: TrackerLocalApiDependencies
): Promise<Response> | undefined {
	if (parts[0] === 'chat-sessions')
		return trackerChatSessionEndpoint(request, parts, {
			...dependencies,
			actor: readActor(request.headers)
		});
	if (parts[0] === 'default-branch-failures')
		return trackerDefaultBranchEndpoint(request, parts, dependencies);
	if (parts[0] === 'watches')
		return trackerWatchEndpoint(request, parts, dependencies.options.watches);
	return trackerItemSpecialResponse(request, parts, dependencies);
}

function trackerItemSpecialResponse(
	request: Request,
	parts: string[],
	dependencies: TrackerLocalApiDependencies
): Promise<Response> | undefined {
	if (!/^items\/[^/]+\/(?:inbox|stage|artifact|reject)$/.test(parts.join('/'))) return undefined;
	const [, id, verb] = parts;
	const actor = readActor(request.headers);
	if (verb === 'inbox')
		return trackerInboxItem(request, id, { ...dependencies, actor }).then((item) =>
			trackerResponse(200, item)
		);
	if (request.method === 'POST' && verb === 'reject')
		return trackerRejectItem(request, id, { ...dependencies, actor }).then((item) =>
			trackerResponse(200, item)
		);
	if (request.method !== 'POST' || (verb !== 'stage' && verb !== 'artifact')) return undefined;
	return writeTrackerPlanning(
		request,
		{ id, verb, actor },
		{
			...dependencies,
			now: dependencies.options.now?.() ?? Date.now()
		}
	).then((item) => trackerResponse(200, item));
}
