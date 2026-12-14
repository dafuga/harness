import type { HubEnv } from '../../../configs/development-tooling/hubEnvConfig.types';
import { hubRateLimit } from '../../../routes/api/[...path]/hubRateLimit';
import type { HubRouteRateLimit } from './hubRouteShell.types';

/** Applies the shared Hub POST rate limit using D1 and the session HMAC secret. */
export function hubRouteRateLimit(
	request: Request,
	env: HubEnv,
	limiter: HubRouteRateLimit = hubRateLimit
): Promise<Response | null> {
	return limiter({
		request,
		db: env.DB,
		secret: env.HARNESS_SESSION_SECRET,
		ip: request.headers.get('CF-Connecting-IP') ?? undefined
	});
}
