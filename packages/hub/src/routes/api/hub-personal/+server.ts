// @harness-uid u_3gjukogf6c
import type { PersonalPrivateEnv } from './personalApiHandlers.types';
import { env } from '$env/dynamic/private';
import type { RequestHandler } from './$types';
import { hubEnvConfig } from '../../../configs/development-tooling/hubEnvConfig';
import { overviewSessions } from '../tracker-overview/trackerOverviewPolicy';
import { personalStoreFor, servePersonal } from './personalApiHandlers';

const handler: RequestHandler = ({ request, platform, url }) => {
	const privateEnv: Record<string, unknown> = { ...env, ...platform?.env };
	const config = hubEnvConfig(privateEnv);
	return servePersonal(request, {
		ownerId: config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID,
		sessions: overviewSessions(config),
		store: personalStoreFor(privateEnv as PersonalPrivateEnv, url.hostname),
		allowLiveFallback: true
	});
};
export const GET = handler;
export const POST = handler;
