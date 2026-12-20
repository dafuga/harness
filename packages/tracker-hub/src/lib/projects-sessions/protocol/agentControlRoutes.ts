import type { TrackerHubEnv } from '../../../models/projects-sessions/TrackerHub.types';
import {
	ensureAgentControlSchema,
	pollAgentControls,
	submitAgentControlResult,
	readAgentControlState,
	reserveAgentControl
} from '../store/agentControlStore';
import type { AgentControlResult } from '../store/agentControlStore.types';

import { parseBody } from './hubRoutes';

export const controlRoot = '/sync/agent-controls/';
function reply(status: number, payload: unknown) {
	const body = JSON.stringify(payload);
	return new Response(body, {
		status,
		headers: {
			'content-type': 'application/json',
			'cache-control': 'no-store',
			'content-length': String(new TextEncoder().encode(body).byteLength)
		}
	});
}
const invalid = () => reply(400, { error: 'invalid control' });
const conflict = () => reply(409, { error: 'run or request changed' });
function label(value: unknown): value is string {
	return typeof value === 'string' && value.trim() !== '' && value.length <= 180;
}

export function routeAgentControl(
	storage: DurableObjectStorage,
	env: TrackerHubEnv,
	{ method, path, peer, body }: { method: string; path: string; peer: string; body: string }
) {
	if (method !== 'POST') return reply(405, { error: 'POST required' });
	const input = parseBody(body);
	const { sql } = storage;
	ensureAgentControlSchema(sql);
	if (path === controlRoot + 'poll') {
		if (Object.keys(input).length !== 1 || !label(input.nonce)) return invalid();
		return reply(200, { commands: pollAgentControls(sql, peer) });
	}
	if (path === controlRoot + 'result') {
		const result = submitAgentControlResult(storage, peer, input as AgentControlResult);
		return result ? reply(200, { accepted: true }) : conflict();
	}
	const actor = env.TRACKER_AGENT_OWNER_ID;
	if (peer !== env.TRACKER_AGENT_OWNER_NODE || !label(actor))
		return reply(403, { error: 'owner required' });
	return ownerControl(storage, actor, path, input);
}

function target(input: Record<string, unknown>) {
	const { project, host, run } = input;
	if (
		!label(project) ||
		!label(host) ||
		typeof run !== 'number' ||
		!Number.isSafeInteger(run) ||
		run < 1
	)
		return null;
	return { project, host, run };
}

function intent(input: Record<string, unknown>) {
	const { requestId, action, position } = input;
	if (
		Object.keys(input).length !== 6 ||
		!label(requestId) ||
		(action !== 'pause' && action !== 'resume') ||
		typeof position !== 'number' ||
		!Number.isSafeInteger(position) ||
		position < 0
	)
		return null;
	return { requestId, action, position } as const;
}

function ownerControl(
	storage: DurableObjectStorage,
	actor: string,
	path: string,
	input: Record<string, unknown>
) {
	const scope = target(input);
	if (!scope) return invalid();
	if (path === controlRoot + 'state') {
		if (Object.keys(input).length !== 3) return invalid();
		const state = readAgentControlState(storage.sql, scope.host, scope.run, scope.project);
		return state ? reply(200, state) : conflict();
	}
	if (path !== controlRoot + 'reserve') return reply(404, { error: 'unknown control' });
	const request = intent(input);
	if (!request) return invalid();
	const result = reserveAgentControl(storage, { actor, ...scope, ...request });
	return result ? reply(result.status === 'pending' ? 202 : 200, result) : conflict();
}
