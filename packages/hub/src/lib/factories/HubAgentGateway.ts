import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { confirmReceipt } from '@dafuga01/factory-runtime/modules/confirmReceipt';
import { sendCommand } from '@dafuga01/factory-runtime/modules/sendCommand';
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
/** 202: the tracker holds the command and the computer has not answered yet. */
const ownerAccess = checkAccess({ who: 'owner', allow: [{ resource: 'projects' }] });
const send = sendCommand({ accepted: [200, 202], rejected: [403, 409] });
const confirm = confirmReceipt({ outcomes: ['pending', 'applied', 'failed'] });
const receiptFields = z.record(z.string(), z.unknown());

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
		project: config.project,
		available,
		// This port never launches runs. Authorization is checked again before each reservation.
		async revoke() {},
		async execute() {
			throw new Error('control-only');
		},
		async control(input, requestId) {
			const guard = ownerAccess(
				{ actor: input.actor, kind: 'browser', resource: 'projects' },
				owner
			);
			if (!guard.allowed || input.actor.id !== owner || !(await available(input.project)))
				return denied();
			const { runId, position: expected } = input.payload as { runId: string; position?: number };
			const target = resolveTarget(runId, config.host, projectId);
			if (!target) return denied();
			const current = await readState(post, target);
			if (current instanceof Response) return current;
			if (input.method === 'runStatus') return report(current, runId);
			return reserveControl({ post, target, current, input, expected, requestId, owner, runId });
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

async function reserveControl(args: {
	post: NonNullable<ReturnType<typeof transport>>;
	target: { project: string; host: string; run: number };
	current: z.infer<typeof state>;
	input: Parameters<HubAgentPort['execute']>[0];
	expected?: number;
	requestId: string;
	owner: string;
	runId: string;
}) {
	const action = actions.get(args.input.method);
	if (!action) return denied();
	const at = args.expected ?? args.current.position;
	if (!canReserve(args.current, at, action)) return stale();
	await args.input.authorize();
	const command = { ...args.target, action, position: at, requestId: args.requestId };
	const reply = await send(async () => bounded(await args.post('reserve', command)));
	if (reply.kind === 'rejected') return reply.status === 409 ? stale() : denied();
	if (reply.kind === 'lost') return unavailable();
	return receipt(reply, { ...command, actor: args.owner }, args.runId);
}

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
/** A reply over 4 KiB is not read: the command then counts as lost. */
async function bounded(response: Response) {
	if (response.status !== 200 && response.status !== 202) return response;
	return Response.json(await readSyncJson(response, 4096), { status: response.status });
}

/** Paused or running is said only for an applied receipt of this exact command. */
function receipt(
	reply: { data: unknown; status?: number },
	expected: Record<string, string | number>,
	runId: string
) {
	const proof = confirm(reply.data, {
		parse: (value) => receiptFields.safeParse(value).data,
		match: (fields) => {
			if (!Object.entries(expected).every(([key, item]) => fields[key] === item)) return;
			const { status } = fields;
			if (reply.status === 202) return status === 'pending' ? status : undefined;
			return status === 'applied' || status === 'failed' ? status : undefined;
		}
	});
	if (!proof.confirmed) return unconfirmed();
	const { position } = proof.receipt;
	if (proof.outcome === 'pending') return hubHttp({ status: 'pending', position, runId }, 202);
	if (proof.outcome === 'failed') return hubHttp({ status: 'failed', position, runId }, 409);
	return hubHttp({ status: expected.action === 'pause' ? 'paused' : 'running', position, runId });
}
