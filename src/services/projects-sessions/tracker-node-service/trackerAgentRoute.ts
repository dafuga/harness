// @harness-uid u_gvqtr5mdwv
import { readItemBody } from '../tracker-local-api-service/trackerLocalItemMutation';
import { trackerFailureResponse } from '../tracker-local-api-service/trackerLocalResponse';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';

export function trackerAgentRoute(
	request: Request,
	path: string,
	runtime: TrackerNativeRuntimeService
): Response | Promise<Response> | undefined {
	const { notificationSource } = runtime;
	if (path === '/agents' && request.method === 'GET')
		return Response.json(notificationSource.listAgents());
	if (path === '/agents' && request.method === 'POST') return registerAgent(request, runtime);
	const match = /^\/agents\/([^/]+)$/.exec(path);
	if (match && request.method === 'DELETE') {
		let name: string;
		try {
			name = decodeURIComponent(match[1]);
		} catch {
			return Response.json({ error: 'invalid agent path' }, { status: 400 });
		}
		return notificationSource.removeAgent(name)
			? Response.json({ ok: true })
			: Response.json({ error: 'agent is not registered on this computer' }, { status: 404 });
	}
	return undefined;
}

async function registerAgent(request: Request, runtime: TrackerNativeRuntimeService) {
	try {
		const { name, url, cmd } = await readItemBody(request);
		const agent = typeof name === 'string' ? name.trim() : '';
		if (!agent || /^[.]{1,2}$/.test(agent) || /[\p{Cc}\p{Cs}]/u.test(agent))
			return Response.json({ error: 'invalid agent name' }, { status: 400 });
		const target = registrationTarget(url, cmd);
		if (!target)
			return Response.json(
				{ error: 'provide exactly one callback URL or command binding' },
				{ status: 400 }
			);
		const registered = runtime.notificationSource.registerAgent(agent, target, runtime.now());
		return registered
			? Response.json(registered, { status: 201 })
			: Response.json(
					{ error: 'callback destination is not configured on this computer' },
					{ status: 400 }
				);
	} catch (error) {
		return trackerFailureResponse(error);
	}
}

function registrationTarget(url: unknown, cmd: unknown) {
	if (typeof url === 'string' && url.trim() && cmd === undefined) return { url };
	if (typeof cmd === 'string' && cmd.trim() && url === undefined) return { cmd };
	return undefined;
}
