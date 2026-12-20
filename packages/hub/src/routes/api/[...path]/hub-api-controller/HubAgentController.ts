// @harness-uid u_pxp6bdo5z4
import {
	AgentsServerFactory,
	controlPayload,
	type AgentAuthority as Authority,
	type AgentIntent as Intent
} from '../../../../lib/factories/AgentsServerFactory';
import type { Context, HubAgentPort } from './HubAgentController.types';
import { IpcRequestValidator } from '../../../../../../desktop/src/validators/development-tooling/IpcRequestValidator';
import { channels } from '../../../../../../desktop/src/models/DesktopBridge.types';
import { hubBody, hubHttp } from '../../../../utils/networking-security/hub-http/hubHttp';
import { hubFail } from '../../../../utils/development-tooling/hubJson';
const controlMethods = new Set(['pauseRun', 'resumeRun', 'runStatus']);
const agentMethods = new Set([
	'providers',
	'startRun',
	'cancelRun',
	'events',
	'openThread',
	'approve',
	'createPlan'
]);

/** Membership is read for every operation. Write never confers owner administration. */
export class HubAgentController {
	constructor(private context: Context) {}
	async handle(): Promise<Response> {
		const { actor, executor, request } = this.context;
		const project = await this.authorize();
		if (!executor || !(await executor.available(project)))
			return hubHttp({ error: 'executor-offline' }, 503);
		if (request.method !== 'POST') return hubHttp({ error: 'method-denied' }, 405);
		const bearer = request.headers.get('authorization')?.startsWith('Bearer ');
		if (!bearer && request.headers.get('origin') !== new URL(request.url).origin)
			return hubHttp({ error: 'origin-denied' }, 403);
		const body = await hubBody(request),
			method = String(body.method);
		if (executor.control && !controlMethods.has(method))
			return hubHttp({ error: 'executor-offline' }, 503);
		const payload = await this.payload(method, body);
		const authorize = async () => {
			const current = await this.authorize();
			if (executor.control && (current.role !== 'owner' || current.ownerId !== actor.id))
				return hubFail('forbidden');
		};
		await authorize();
		const input = { project, actor, method, payload, authorize };
		const response =
			(await agentControl(executor, input, body.requestId)) ??
			hubHttp(await executor.execute(input));
		await authorize();
		return response;
	}
	private async authorize() {
		const { api, actor, projectId, executor } = this.context;
		const project = await api.getProject(actor, projectId).catch(async (cause) => {
			await executor?.revoke(actor.id, projectId);
			throw cause;
		});
		if (!['owner', 'writer'].includes(project.role)) {
			await executor?.revoke(actor.id, projectId);
			return hubFail('forbidden');
		}
		return project;
	}

	private async payload(method: string, body: Record<string, unknown>): Promise<unknown> {
		const { projectId, projection, actor } = this.context;
		if (controlMethods.has(method)) return controlPayload(body) ?? hubFail('invalid-input');
		if (!agentMethods.has(method)) return hubFail('invalid-input');
		const input = agentInput(body.input, projectId);
		if (method === 'events') return eventCursor(input);
		const parsed = new IpcRequestValidator().parse(channels[method as keyof typeof channels], {
			...input,
			projectId
		});
		if (['providers', 'cancelRun'].includes(method)) return parsed;
		const revision = agentRevision(method, body);
		const snapshot = await projection.snapshot(actor, projectId, {
			branch: revision.branch,
			commit: revision.commit
		});
		if (
			!snapshot.revision.atTip ||
			snapshot.revision.commit !== revision.commit ||
			revision.branch === 'harness-evidence'
		)
			return hubFail('revision-mismatch');
		return { input: parsed, revision, requestId: body.requestId };
	}
}

function agentInput(value: unknown, projectId: string): Record<string, unknown> {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return hubFail('invalid-input');
	const input = value as Record<string, unknown>;
	if (input.projectId !== undefined && input.projectId !== projectId)
		return hubFail('invalid-input');
	return input;
}
function eventCursor(input: Record<string, unknown>) {
	if (
		typeof input.runId !== 'string' ||
		!Number.isSafeInteger(input.after) ||
		Number(input.after) < 0
	)
		return hubFail('invalid-input');
	return { runId: input.runId, after: input.after };
}
function agentRevision(method: string, body: Record<string, unknown>) {
	if (
		method === 'startRun' &&
		(typeof body.requestId !== 'string' ||
			!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(body.requestId))
	)
		return hubFail('invalid-input');
	const revision = body.revision as { branch?: unknown; commit?: unknown } | undefined;
	if (typeof revision?.branch !== 'string' || typeof revision.commit !== 'string')
		return hubFail('invalid-input');
	return { branch: revision.branch, commit: revision.commit };
}

export type { HubAgentPort } from './HubAgentController.types';

type Execution = Parameters<HubAgentPort['execute']>[0];
const actions = new Map<string, Intent['action']>([
	['startRun', 'start'],
	['pauseRun', 'pause'],
	['resumeRun', 'resume'],
	['runStatus', 'status']
]);
const statusCodes = new Map<string, number>([
	['unconfirmed', 502],
	['unavailable', 502],
	['waiting-for-computer', 202],
	['failed', 409]
]);

/** Existing executors keep their original start protocol. New controls require a scoped executor. */
async function agentControl(port: HubAgentPort, input: Execution, requestId: unknown) {
	if (port.control && typeof requestId === 'string') return port.control(input, requestId);
	const action = actions.get(input.method);
	if (!action || (action === 'start' && !port.runScope)) return null;
	if (!port.runScope || typeof requestId !== 'string')
		return hubHttp({ error: 'executor-offline' }, 503);
	const scope = await port.runScope(input, requestId);
	if (!scope) return hubHttp({ error: 'forbidden' }, 403);
	const run = resolveRunId(action, scope, input.payload);
	if (!run) return hubHttp({ error: 'forbidden' }, 403);
	const body = {
		actor: input.actor.id,
		account: input.project.id,
		task: scope.task,
		host: scope.host,
		run,
		action,
		correlation: requestId
	};
	await input.authorize();
	return executeScoped(port, input, scope, body);
}

function resolveRunId(action: Intent['action'], scope: Authority, payload: unknown) {
	if (action === 'start') return scope.run;
	if (payload && typeof payload === 'object' && 'runId' in payload) {
		const candidate = (payload as { runId: unknown }).runId;
		return typeof candidate === 'string' ? candidate : null;
	}
	return null;
}

async function executeScoped(port: HubAgentPort, input: Execution, scope: Authority, body: Intent) {
	let conflict = false;
	const result = await AgentsServerFactory(body, scope, async (intent) => {
		const call = dispatchOnce(port, input, intent);
		if (call === payloadConflict) {
			conflict = true;
			return null;
		}
		return call;
	});
	if (conflict) return hubHttp({ error: 'request-conflict' }, 409);
	if (result.status === 'denied') return hubHttp({ error: 'forbidden' }, 403);
	const code = statusCodes.get(result.status);
	return code ? hubHttp(result, code) : hubHttp({ ...result, runId: body.run });
}

// Coalesce concurrent requests on this executor. Durable replay belongs to its receipt store.
const payloadConflict = Symbol('payload-conflict');
const pending = new WeakMap<
	HubAgentPort,
	Map<string, { fingerprint: string; reply: Promise<unknown> }>
>();
function dispatchOnce(
	port: HubAgentPort,
	input: Execution,
	intent: NonNullable<Execution['intent']>
) {
	const requests = pending.get(port) ?? new Map();
	pending.set(port, requests);
	const key = canonicalJson([intent.actor, intent.account, intent.correlation]);
	const fingerprint = canonicalJson([intent, input.payload]);
	const active = requests.get(key);
	if (active) return active.fingerprint === fingerprint ? active.reply : payloadConflict;
	const reply = port.execute({ ...input, intent }).finally(() => requests.delete(key));
	requests.set(key, { fingerprint, reply });
	return reply;
}

function canonicalJson(value: unknown): string {
	if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
	if (!value || typeof value !== 'object') return JSON.stringify(value) ?? 'undefined';
	const entries = Object.entries(value as Record<string, unknown>)
		.filter(([, item]) => item !== undefined)
		.sort(([left], [right]) => left.localeCompare(right));
	return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}
