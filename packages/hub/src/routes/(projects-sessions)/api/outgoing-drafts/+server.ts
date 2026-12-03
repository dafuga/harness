// @harness-uid u_n6dmwj3gpk
import type { PersonalPrivateEnv } from '../../../api/hub-personal/personalApiHandlers.types';
import { env } from '$env/dynamic/private';
import type { RequestHandler } from './$types';
import { hubEnvConfig } from '../../../../configs/development-tooling/hubEnvConfig';
import { overviewSessions } from '../../../api/tracker-overview/trackerOverviewPolicy';
import { serveOutgoingDrafts } from './serveOutgoingDrafts';
import { outgoingGateway } from './outgoingGateway';
import {
	personalStoreFor,
	serveMockOutgoingDrafts
} from '../../../api/hub-personal/personalApiHandlers';

const handler: RequestHandler = ({ request, platform, url }) => {
	const privateEnv: Record<string, unknown> = { ...env, ...platform?.env };
	const config = hubEnvConfig(privateEnv);
	const ownerId = config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID;
	const sessions = overviewSessions(config);
	const store = personalStoreFor(privateEnv as PersonalPrivateEnv, url.hostname);
	if (store) return serveMockOutgoingDrafts(request, { ownerId, sessions, store });
	return serveOutgoingDrafts(request, {
		ownerId,
		sessions,
		gateway: outgoingGateway(privateEnv.HARNESS_TRACKER_OUTGOING_GATEWAY),
		fetcher: fetch,
		now: Date.now()
	});
};
export const GET = handler;
export const POST = handler;
