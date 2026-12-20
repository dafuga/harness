import { z } from 'zod';
import { TrackerSyncAuth } from '../../../../tracker-hub/src/lib/projects-sessions/auth/trackerSyncAuth';
import type { HubAgentPort } from '../../controllers/HubAgentController';
import { outgoingGateway } from '../../routes/(projects-sessions)/api/outgoing-drafts/outgoingGateway';
import { readSyncJson } from '../../routes/api/sync/syncHttp';
import { hubHttp } from '../../utils/networking-security/hub-http/hubHttp';

const node = z.string().regex(/^[a-z0-9][a-z0-9.-]{0,79}$/);
const label = z.string().min(1).max(180);
const binding = z.strictObject({
	node,
	project: label,
	host: node,
	trackerProject: label.optional(),
	origin: z.string(),
	key: z.string(),
	access: z.strictObject({ id: z.string(), secret: z.string() }).optional()
});
const position = z.number().int().nonnegative().safe();
const state = z.strictObject({ position, paused: z.boolean(), pending: z.boolean() });
const stale = () => hubHttp({ error: 'request-conflict' }, 409);
const unavailable = () => hubHttp({ error: 'executor-offline' }, 503);
const unconfirmed = () => hubHttp({ error: 'unconfirmed' }, 502);
const denied = () => hubHttp({ error: 'forbidden' }, 403);

function transport(config: z.infer<typeof binding>, fetcher: typeof fetch) {
	const { origin, key, access } = config;
	const connection = outgoingGateway(JSON.stringify({ origin, key, access }));
	if (!connection) return;
	const signer = new TrackerSyncAuth(connection.key);
	return async (route: 'state' | 'reserve', data: object) => {
		const pathAndQuery = '/sync/agent-controls/' + route;
		const method = 'POST',
			body = JSON.stringify(data);
		const authorization = await signer.authorizationHeader({ method, pathAndQuery, body });
		return fetcher(new URL(pathAndQuery, connection.origin), {
			method,
			body,
			redirect: 'error',
			signal: AbortSignal.timeout(18000),
			headers: {
				authorization,
				'content-type': 'application/json',
				'x-tracker-node': config.node,
				...(access && {
					'CF-Access-Client-Id': access.id,
					'CF-Access-Client-Secret': access.secret
				})
			}
		});
	};
}

// Only the server binding selects the Worker, signed peer and project mapping.
export function hubAgentGateway(
	raw: unknown,
	owner: string | undefined,
	fetcher: typeof fetch = fetch
): HubAgentPort | undefined {
	if (!owner || typeof raw !== 'string') return;
	let config: z.infer<typeof binding>;
	try {
		config = binding.parse(JSON.parse(raw));
	} catch {
		return;
	}
	const post = transport(config, fetcher);
	if (!post) return;
	const projectId = config.trackerProject ?? config.project;
	const available: HubAgentPort['available'] = async (project) =>
		project.id === config.project && project.role === 'owner' && project.ownerId === owner;
	return {
		available,
		// This port never launches runs. Authorization is checked again before each reservation.
		async revoke() {},
		async execute() {
			throw new Error('control-only');
		},
		async control(input, requestId) {
			if (input.actor.id !== owner || !(await available(input.project))) return denied();
			const { runId, position: expected } = input.payload as { runId: string; position?: number };
			const target = resolveTarget(runId, config.host, projectId);
			if (!target) return denied();
			const current = await readState(post, target);
			if (current instanceof Response) return current;
			if (input.method === 'runStatus') return report(current, runId);
			const action = actions.get(input.method);
			if (!action) return denied();
			const at = expected ?? current.position;
			if (!canReserve(current, at, action)) return stale();
			await input.authorize();
			const command = { ...target, action, position: at, requestId };
			try {
				return await receipt(await post('reserve', command), { ...command, actor: owner }, runId);
			} catch {
				return unavailable();
			}
		}
	};
}

function resolveTarget(runId: string, host: string, project: string) {
	const run = Number(runId.split('#')[1]);
	if (!Number.isSafeInteger(run) || run < 1 || runId !== host + '#' + run) return;
	return { project, host, run };
}

const actions = new Map([
	['pauseRun', 'pause'],
	['resumeRun', 'resume']
]);

// The Worker replays an identical durable receipt before checking the new position.
// Never report an older command after another terminal command has superseded it.
function canReserve(current: z.infer<typeof state>, at: number, action: string) {
	if (at === current.position) return current.paused !== (action === 'pause');
	return at === current.position - 1 && !current.pending;
}

async function readState(post: NonNullable<ReturnType<typeof transport>>, target: object) {
	try {
		const response = await post('state', target);
		if (response.status !== 200) return failure(response);
		return state.safeParse(await readSyncJson(response, 4096)).data ?? unconfirmed();
	} catch {
		return unavailable();
	}
}

function failure(response: Response) {
	if (response.status === 409) return stale();
	if (response.status === 403) return denied();
	return response.ok ? unconfirmed() : unavailable();
}
function report(current: z.infer<typeof state>, runId: string) {
	const last = current.paused ? 'paused' : 'running';
	const status = current.pending ? 'pending' : last;
	return hubHttp({ status, position: current.position, runId }, current.pending ? 202 : 200);
}
async function receipt(
	response: Response,
	expected: Record<string, string | number>,
	runId: string
) {
	if (response.status !== 200 && response.status !== 202) return failure(response);
	const value = await readSyncJson(response, 4096);
	const fields = z.record(z.string(), z.unknown()).safeParse(value).data;
	if (!fields) return unconfirmed();
	if (!Object.entries(expected).every(([key, item]) => fields[key] === item)) return unconfirmed();
	const { status, position } = fields;
	if (response.status === 202)
		return status === 'pending' ? hubHttp({ status, position, runId }, 202) : unconfirmed();
	if (status === 'failed') return hubHttp({ status, position, runId }, 409);
	if (status !== 'applied') return unconfirmed();
	return hubHttp({ status: expected.action === 'pause' ? 'paused' : 'running', position, runId });
}
