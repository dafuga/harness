import { z } from 'zod';
import type { HubAgentPort } from '../../controllers/HubAgentController';
import { hubHttp } from '../../utils/networking-security/hub-http/hubHttp';

const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:@-]{0,127}$/);
const hostId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/);
const runId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}#[1-9]\d{0,18}$/);
const safePosition = z.number().int().nonnegative().refine(Number.isSafeInteger);
const action = z.enum(['start', 'pause', 'resume', 'status']);
const request = z.strictObject({
	actor: id,
	account: id,
	task: id,
	host: hostId,
	correlation: id,
	run: runId,
	action
});
type Intent = z.infer<typeof request>;
export type Authority = Omit<Intent, 'action'> & {
	allowed: readonly Intent['action'][];
	online: boolean;
	state: 'ready' | 'running' | 'paused' | 'stalled';
	position: number;
	receipt?: unknown;
};
type Host = (intent: Readonly<Intent & { position: number }>) => Promise<unknown>;
const receipt = request.extend({
	position: safePosition,
	state: z.enum(['running', 'paused', 'stalled', 'failed'])
});
const required = { start: ['ready'], pause: ['running'], resume: ['paused', 'stalled'] } as const;
const success = { start: 'running', pause: 'paused', resume: 'running' } as const;
const scopeKeys = ['actor', 'account', 'task', 'host', 'run', 'correlation'] as const;
const intentKeys = [...scopeKeys, 'action'] as const;

/** Authority comes from the authenticated handler and current run, never from the body.
 * Only the bound host adapter may supply a receipt. It owns IO and correlation deduplication.
 */
export async function AgentsServerFactory(body: unknown, scope: Authority, host: Host) {
	const parsed = request.safeParse(body);
	if (!parsed.success || !scopeMatches(parsed.data, scope)) return { status: 'denied' } as const;
	const intent = parsed.data;
	if (scope.receipt !== undefined) return verifyReceipt(intent, scope.receipt, 0);
	const blocked = guardDispatch(intent, scope);
	if (blocked) return blocked;
	try {
		const raw = await host(Object.freeze({ ...intent, position: scope.position }));
		return verifyReceipt(intent, raw, scope.position);
	} catch {
		return { status: 'unavailable' } as const;
	}
}

function scopeMatches(intent: Intent, scope: Authority) {
	return (
		scopeKeys.every((key) => intent[key] === scope[key]) &&
		intent.run.startsWith(`${scope.host}#`) &&
		scope.allowed.includes(intent.action) &&
		Number.isSafeInteger(scope.position) &&
		scope.position >= 0
	);
}

function guardDispatch(intent: Intent, scope: Authority) {
	if (intent.action !== 'status' && !required[intent.action].some((s) => s === scope.state))
		return { status: 'denied' } as const;
	if (!scope.online)
		return {
			status: 'waiting-for-computer',
			host: scope.host,
			run: intent.run,
			position: scope.position
		} as const;
	if (scope.state === 'stalled' && intent.action === 'status')
		return { status: 'stalled', run: intent.run, position: scope.position } as const;
	return null;
}

function verifyReceipt(intent: Intent, raw: unknown, minPosition: number) {
	const result = receipt.safeParse(raw);
	if (!result.success || !matches(intent, result.data, minPosition))
		return { status: 'unconfirmed' } as const;
	return { status: result.data.state, run: intent.run, position: result.data.position } as const;
}

function matches(intent: Intent, result: z.infer<typeof receipt>, minPosition: number) {
	return (
		intentKeys.every((key) => result[key] === intent[key]) &&
		result.position >= minPosition &&
		(intent.action === 'status' ||
			result.state === 'failed' ||
			result.state === 'stalled' ||
			result.state === success[intent.action])
	);
}

const control = z.strictObject({
	method: z.enum(['pauseRun', 'resumeRun', 'runStatus']),
	requestId: z.string().uuid(),
	input: z.strictObject({ runId, position: safePosition.optional() })
});
export function controlPayload(body: unknown) {
	return control.safeParse(body).data?.input;
}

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
export async function agentControl(port: HubAgentPort, input: Execution, requestId: unknown) {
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
