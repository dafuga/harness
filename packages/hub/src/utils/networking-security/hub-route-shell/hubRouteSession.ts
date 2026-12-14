import type { HubEnv } from '../../../configs/development-tooling/hubEnvConfig.types';
import { authConfig } from '../../../lib/verification-evidence/server/auth/authConfig';
import { createD1AuthStore } from '../../../lib/verification-evidence/server/auth/auth';
import { authSecrets } from '../../../lib/verification-evidence/server/auth/authSecrets';
import { RequestSessionService } from '../../../lib/verification-evidence/server/auth/request-session-service/RequestSessionService';
import { SessionRepository } from '../../../repositories/projects-sessions/SessionRepository';
import { hasAuthorization } from '../../verification-evidence/authHttp';
import { hubRouteResponse } from './hubRouteResponse';
import type {
	HubRouteAuthOptions,
	HubRouteAuthOutcome,
	HubRouteSessionResolver
} from './hubRouteShell.types';

const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];

/** Builds the canonical Hub request session resolver from HubEnv (cookie or native bearer). */
export function createHubRouteSessions(env: HubEnv): RequestSessionService | null {
	const config = authConfig(env);
	if (!config || !env.DB) return null;
	const repository = new SessionRepository({
		store: createD1AuthStore(env.DB).sessions,
		secrets: authSecrets(config.secret),
		now: () => Date.now()
	});
	return new RequestSessionService({ sessions: repository, origin: config.origin });
}

function deny(error: string, status: number, options: HubRouteAuthOptions): HubRouteAuthOutcome {
	return { ok: false, response: hubRouteResponse({ error }, { status, headers: options.headers }) };
}

function checkOrigin(
	request: Request,
	options: HubRouteAuthOptions,
	resolver: HubRouteSessionResolver | null
): HubRouteAuthOutcome | null {
	if (!options.originCheck || SAFE_METHODS.includes(request.method)) return null;
	if (options.auth !== 'browser' && hasAuthorization(request)) return null;
	if (!resolver) return deny('unavailable', 503, options);
	return resolver.crossOrigin(request) ? deny('origin-denied', 403, options) : null;
}

/** Enforces fail-closed origin check on browser writes, session resolution, and optional owner check. */
export async function hubRouteSession(
	request: Request,
	env: HubEnv,
	options: HubRouteAuthOptions
): Promise<HubRouteAuthOutcome> {
	const resolver =
		options.sessions !== undefined ? options.sessions : createHubRouteSessions(env);
	if (options.auth === 'browser' && hasAuthorization(request))
		return deny('session-required', 401, options);
	const originDenied = checkOrigin(request, options, resolver);
	if (originDenied) return originDenied;
	if (options.auth === 'none') return { ok: true, session: null, actor: null };
	const session = resolver ? await resolver.resolve(request) : null;
	if (!session) return deny('session-required', 401, options);
	if (options.auth === 'browser' && session.kind !== 'browser')
		return deny('session-required', 401, options);
	const ownerId = env.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID;
	if (options.auth === 'owner' && (!ownerId || session.actor.id !== ownerId))
		return deny('forbidden', 403, options);
	return { ok: true, session, actor: session.actor };
}
