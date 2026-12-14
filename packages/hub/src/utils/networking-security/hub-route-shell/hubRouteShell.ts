import { hubEnvConfig } from '../../../configs/development-tooling/hubEnvConfig';
import { hubRouteBody } from './hubRouteBody';
import { hubRouteRateLimit } from './hubRouteRateLimit';
import { hubRouteError, hubRouteResponse } from './hubRouteResponse';
import { hubRouteSession } from './hubRouteSession';
import type { HubRouteContext, HubRouteHeadersMode, HubRouteOptions } from './hubRouteShell.types';

function methodAllowed(request: Request, allowed?: string | readonly string[]): boolean {
	if (!allowed) return true;
	return typeof allowed === 'string'
		? request.method === allowed
		: allowed.includes(request.method);
}

async function runGuards<TBody>(
	request: Request,
	options: HubRouteOptions,
	headers: HubRouteHeadersMode
): Promise<{ ok: true; context: HubRouteContext<TBody> } | { ok: false; response: Response }> {
	const config = options.env ?? hubEnvConfig({});
	const limited =
		options.rateLimit === false
			? null
			: await hubRouteRateLimit(request, config, options.rateLimiter);
	if (limited) return { ok: false, response: limited };
	const auth = await hubRouteSession(request, config, {
		auth: options.auth ?? 'session',
		originCheck: options.originCheck ?? true,
		headers,
		sessions: options.sessions
	});
	if (!auth.ok) return auth;
	const body = (options.readBody === 'json' ? await hubRouteBody(request) : undefined) as TBody;
	return {
		ok: true,
		context: { request, env: config, session: auth.session, actor: auth.actor, body }
	};
}

/**
 * Shared Hub route shell: method check -> rate limit -> origin/session/owner check ->
 * optional JSON body read -> single operation -> error mapping.
 */
export async function hubRouteShell<TBody = undefined>(
	request: Request,
	options: HubRouteOptions,
	run: (context: HubRouteContext<TBody>) => Promise<Response | unknown>
): Promise<Response> {
	const headers = options.headers ?? 'hub';
	if (!methodAllowed(request, options.method)) {
		const error = options.methodError ?? 'method-not-allowed';
		return hubRouteResponse({ error }, { status: 405, headers });
	}
	try {
		const guarded = await runGuards<TBody>(request, options, headers);
		if (!guarded.ok) return guarded.response;
		const result = await run(guarded.context);
		return result instanceof Response ? result : hubRouteResponse(result, { headers });
	} catch (error) {
		return hubRouteError(error, headers);
	}
}
