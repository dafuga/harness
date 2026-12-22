import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../configs/development-tooling/hubEnvConfig';
import { readPublishedHome } from '../../routes/api/hub-home/homeStore';
import { overviewSessions } from '../../routes/api/tracker-overview/trackerOverviewPolicy';
import { denied, missing, serveMap, unavailable } from '../../routes/api/maps/mapPolicy';
import type { HubApiFactoryHandler } from './hubApiFactoryDispatch.types';

const routes = {
	read: /^\/api\/maps\/([^/]+)$/,
	approve: /^\/api\/maps\/([^/]+)\/approve$/,
	answer: /^\/api\/maps\/([^/]+)\/tickets\/([1-9]\d{0,11})\/answer$/
};

/** The owner with project scope. Anyone else is told the map is missing. */
const access = checkAccess({ who: 'owner', allow: [{ resource: 'projects' }] });

/** PlansServerFactory map operations. Resolve only the owner's published project plan. */
export function createFactoryRouteHandler(
	factory: 'PlansServerFactory',
	operation: keyof typeof routes
): HubApiFactoryHandler {
	return async ({ request, platform }) => {
		try {
			const url = new URL(request.url);
			const match = routes[operation].exec(url.pathname);
			if (
				factory !== 'PlansServerFactory' ||
				!match ||
				url.search ||
				request.method !== (operation === 'read' ? 'GET' : 'POST')
			)
				return missing();
			if (!trustedOrigin(request, platform)) return denied();
			const privateEnv: Record<string, unknown> = { ...env, ...platform?.env };
			return await resolveMap(
				request,
				privateEnv,
				decodeURIComponent(match[1]),
				match[2] ? Number(match[2]) : undefined
			);
		} catch {
			return unavailable();
		}
	};
}

async function resolveMap(
	request: Request,
	privateEnv: Record<string, unknown>,
	task: string,
	id?: number
) {
	const config = hubEnvConfig(privateEnv);
	const owner = config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID;
	const session = await ownerSession(config, request);
	if (!owner || !session) return missing();
	const bucket = config.CACHE;
	const raw = privateEnv.HARNESS_WAYFINDER_MAPS;
	if (!bucket || typeof raw !== 'string') return unavailable();

	const home = await readPublishedHome(bucket, owner, Date.now());
	const plans = home?.plans.filter((plan) => plan.id === task);
	if (plans?.length !== 1) return missing();
	const { project, updatedAt } = plans[0];
	return await serveMap(
		request,
		{
			owner,
			actor: session.actor.id,
			task,
			project,
			updatedAt,
			bucket,
			configuration: JSON.parse(raw)
		},
		id
	);
}

async function ownerSession(config: ReturnType<typeof hubEnvConfig>, request: Request) {
	const session = await overviewSessions(config)?.resolve(request);
	return session && access(session, config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID).allowed
		? session
		: null;
}

function trustedOrigin(request: Request, platform?: App.Platform) {
	if (request.method === 'GET') return true;
	const configured = platform?.env.HARNESS_PUBLIC_ORIGIN ?? env.HARNESS_PUBLIC_ORIGIN;
	if (!configured) return false;
	const origin = new URL(configured).origin;
	return (
		origin !== 'null' &&
		new URL(request.url).origin === origin &&
		request.headers.get('origin') === origin
	);
}
