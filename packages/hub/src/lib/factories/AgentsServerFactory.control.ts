import { z } from 'zod';
import { HubAgentController } from '../../controllers/HubAgentController';
import { hubEnvConfig } from '../../configs/development-tooling/hubEnvConfig';
import { hubRuntime } from '../../routes/api/[...path]/hubRuntime';
import { hubHttpFailure } from '../../routes/api/[...path]/hub-api-controller/hubHttp';
import type { HubApiRuntime } from '../../utils/networking-security/hubRuntime';
import { hubBody, hubHttp } from '../../utils/networking-security/hub-http/hubHttp';
import { mergeEnv } from './hubApiFactoryHandlers';
import type { HubApiFactoryEvent } from './hubApiFactoryDispatch.types';
import { hubAgentGateway } from './HubAgentGateway';

const route = /^\/api\/runs\/([^/]+)\/(pause|resume)$/;
const command = z.strictObject({
	requestId: z.string().uuid(),
	position: z.number().int().nonnegative().safe()
});

/** @pure The same request in the words of the project agent endpoint. */
function asAgentRequest(request: Request, body: object) {
	const headers = new Headers(request.headers);
	headers.delete('content-length');
	return new Request(request.url, { method: 'POST', headers, body: JSON.stringify(body) });
}

function matchRunRoute(request: Request) {
	const url = new URL(request.url);
	const [, run, action] = route.exec(url.pathname) ?? [];
	if (!run || url.search || request.method !== 'POST') return hubHttp({ error: 'not-found' }, 404);
	// Only the Hub's own page, whatever kind of session asks.
	if (request.headers.get('origin') !== url.origin) return hubHttp({ error: 'origin-denied' }, 403);
	return { run, action };
}

/**
 * Pause and resume by run, for AgentsServerFactory. Nothing is decided here that the project
 * agent endpoint does not decide: the same membership check, gateway and tracker command.
 */
export async function serveRunControl(request: Request, runtime: HubApiRuntime) {
	try {
		const matched = matchRunRoute(request);
		if (matched instanceof Response) return matched;
		const actor = await runtime.auth.actor(request);
		if (!actor) return hubHttp({ error: 'session-required' }, 401);
		const executor = runtime.agent;
		if (!executor?.project) return hubHttp({ error: 'executor-offline' }, 503);
		const body = command.safeParse(await hubBody(request));
		if (!body.success) return hubHttp({ error: 'invalid-input' }, 400);
		const { requestId, position } = body.data;
		const input = { runId: decodeURIComponent(matched.run), position };
		const forwarded = asAgentRequest(request, { method: matched.action + 'Run', requestId, input });
		const { api, projection } = runtime.connect();
		const context = { api, projection, actor, request: forwarded, executor };
		return await new HubAgentController({ ...context, projectId: executor.project }).handle();
	} catch (error) {
		return hubHttpFailure(error);
	}
}

export function handleRunControl({ request, platform }: HubApiFactoryEvent): Promise<Response> {
	const bindings = mergeEnv(platform);
	const runtime = hubRuntime(hubEnvConfig(bindings));
	runtime.agent = hubAgentGateway(bindings.HARNESS_TRACKER_AGENT_GATEWAY, runtime.projectOwnerId);
	return serveRunControl(request, runtime);
}
