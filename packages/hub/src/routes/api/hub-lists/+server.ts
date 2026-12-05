// @harness-uid u_w5ucbyejcb
import { env } from '$env/dynamic/private';
import type { RequestHandler } from './$types';
import { hubEnvConfig } from '../../../configs/development-tooling/hubEnvConfig';
import { overviewSessions } from '../tracker-overview/trackerOverviewPolicy';
import { listsStoreFor, serveLists } from './listsApiHandlers';

const handler: RequestHandler = ({ request, platform, url }) => {
	const privateEnv: Record<string, unknown> = { ...env, ...platform?.env };
	const config = hubEnvConfig(privateEnv);
	return serveLists(request, {
		ownerId: config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID,
		sessions: overviewSessions(config),
		store: listsStoreFor(privateEnv, url.hostname, config)
	});
};
export const GET = handler;
export const POST = handler;
