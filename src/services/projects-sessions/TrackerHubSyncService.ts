// @harness-uid u_jkomno4o5u
import {
	outgoingDraftOwnerApi,
	outgoingDraftOwnerPath
} from './tracker-outgoing-draft-service/outgoingDraftOwnerApi';
import {
	outgoingDraftBodyLimit,
	outgoingDraftSubPath,
	outgoingDraftSyncPath
} from './tracker-outgoing-draft-service/outgoingDraftAgentApi';
import { serveSyncedDraft } from './tracker-hub-sync/serveSyncedDraft';
import type {
	TrackerHubOptions,
	TrackerHubRequest,
	TrackerWireObject
} from './TrackerHubSyncService.types';
import { readTrackerHubBody, trackerHubResponse } from './tracker-hub-sync/hubHttp';
import { TrackerHubInputError } from './tracker-hub-sync/TrackerHubInputError';
import { TrackerHubPolls } from './tracker-hub-sync/TrackerHubPolls';
import {
	grantDuePermission,
	parseBody,
	recordFleetTelemetry,
	grantNucPermission,
	receiveJournalPush
} from './tracker-hub-sync/hubRoutes';
import { readJournalPage } from './tracker-hub-sync/readJournalPage';

/** Serves the Tracker 122e190 sync protocol over an injected HTTP transport and journal. */
export class TrackerHubSyncService {
	readonly #options: TrackerHubOptions;
	readonly #polls: TrackerHubPolls;
	readonly #seen = new Map<string, string>();

	constructor(options: TrackerHubOptions) {
		this.#options = options;
		this.#polls = new TrackerHubPolls((wake) => options.store.subscribe(wake));
	}

	/** Return a JSON HTTP response or reject with the request's cancellation reason. */
	async handle(request: TrackerHubRequest): Promise<Response> {
		const { method, signal } = request;
		try {
			signal?.throwIfAborted();
			const draft =
				request.pathAndQuery === outgoingDraftOwnerPath ||
				outgoingDraftSubPath(request.pathAndQuery, outgoingDraftSyncPath) !== undefined;
			const body =
				method === 'POST'
					? await readTrackerHubBody(request, draft ? outgoingDraftBodyLimit : undefined)
					: '';
			signal?.throwIfAborted();
			return await this.authenticateAndRoute(request, body);
		} catch (error) {
			signal?.throwIfAborted();
			if (error instanceof TrackerHubInputError) {
				return trackerHubResponse(error.status, { error: error.message });
			}
			return trackerHubResponse(500, { error: 'internal server error' });
		}
	}

	/** Return a snapshot of the last authenticated contact for each reported node label. */
	peers(): Readonly<Record<string, string>> {
		return Object.fromEntries(this.#seen);
	}

	private authenticateAndRoute(
		request: TrackerHubRequest,
		body: string
	): Response | Promise<Response> {
		const { method, pathAndQuery, headers } = request;
		const now = this.#options.now?.() ?? Date.now();
		if (pathAndQuery === outgoingDraftOwnerPath)
			return ownerRoute(this.#options, request, body, now);
		const authorization = headers.get('authorization') ?? undefined;
		const label = headers.get('x-tracker-node') ?? '';
		const peer = label === '' ? '?' : label;
		const auth = this.authForNode(peer);
		if (!auth?.verify({ method, pathAndQuery, body }, authorization, now)) {
			return trackerHubResponse(401, { error: 'unauthorized' });
		}
		this.#seen.set(peer, new Date(now).toISOString());
		return (
			this.fleetRoute(request, body, peer) ??
			routeHubRequest(this.#options, this.#polls, request, { body, peer })
		);
	}

	private authForNode(peer: string) {
		const dedicated = this.#options.nodeAuth?.get(peer);
		return peer === 'dcnuc3' ? dedicated : (dedicated ?? this.#options.auth);
	}

	private fleetRoute({ method, pathAndQuery }: TrackerHubRequest, body: string, peer: string) {
		const service = this.#options.outgoingDrafts;
		const subPath = outgoingDraftSubPath(pathAndQuery, outgoingDraftSyncPath);
		if (peer === 'dcnuc3' || !service || subPath === undefined) return undefined;
		return serveSyncedDraft(service, { method, subPath, body }, peer);
	}
}

function routeHubRequest(
	options: TrackerHubOptions,
	polls: TrackerHubPolls,
	{ method, pathAndQuery, signal }: TrackerHubRequest,
	{ body, peer }: { body: string; peer: string }
): Response | Promise<Response> {
	const [path] = pathAndQuery.split('?', 1);
	switch (`${method} ${path}`) {
		case 'POST /sync/push':
			return receiveJournalPush(
				options.store,
				body,
				options.reviewIncomingAdds,
				scopedSender(options, peer)
			);
		case 'GET /sync/pull':
			return readJournalPage(options, polls, {
				query: new URLSearchParams(pathAndQuery.slice(path.length)),
				signal,
				peer
			});
		case 'GET /sync/health':
			return trackerHubResponse(200, {
				ok: true,
				hub: options.store.node,
				db_id: options.store.dbId,
				max: options.store.maxSeq()
			});
		case 'POST /sync/permit-nuc':
			return grantNucPermission(options, body, peer);
		case 'POST /sync/permit-automatic':
		case 'POST /sync/permit-due':
			return grantDuePermission(options, body, peer, path === '/sync/permit-automatic');
		case 'POST /sync/machine':
			return recordFleetTelemetry(options, body, peer);
		default:
			return coordinateHubRequest(options, { method, path, body, peer });
	}
}

function scopedSender({ nodeAuth }: TrackerHubOptions, peer: string) {
	return nodeAuth?.has(peer) ? peer : undefined;
}

function ownerRoute(
	options: TrackerHubOptions,
	request: TrackerHubRequest,
	body: string,
	now: number
) {
	const {
		outgoingDrafts: service,
		outgoingOwnerAuth: auth,
		agentChannelManagement: channels
	} = options;
	return service && auth
		? outgoingDraftOwnerApi({ service, auth, channels }, request, body, now)
		: trackerHubResponse(404, { error: 'not found' });
}

function coordinateHubRequest(
	options: TrackerHubOptions,
	request: { method: string; path: string; body: string; peer: string }
) {
	if (request.method !== 'POST' || !['/sync/area-claim', '/sync/landing'].includes(request.path))
		return trackerHubResponse(404, { error: 'not found' });
	const command = request.path === '/sync/landing' ? options.landing : options.claimAreas;
	if (!command) return trackerHubResponse(404, { error: 'coordination authority unavailable' });
	const input = parseBody(request.body);
	if (request.peer === 'dcnuc3' && !nucCoordinationAllowed(options, input))
		return trackerHubResponse(403, { error: 'coordination outside this node scope' });
	return trackerHubResponse(200, command(input, request.peer));
}

function nucCoordinationAllowed(
	options: TrackerHubOptions,
	{ id, repo, project }: TrackerWireObject
) {
	return (
		typeof id === 'string' &&
		typeof repo === 'string' &&
		repo.toLowerCase() === 'dafuga/harness' &&
		(project === undefined || project === 'harness') &&
		options.allowNucItem?.(id) === true
	);
}
