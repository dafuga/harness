import { z } from 'zod';
import type { HubAgentPort } from '../../controllers/HubAgentController';
import { hubHttp } from '../../utils/networking-security/hub-http/hubHttp';

const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:@-]{0,127}$/);
const action = z.enum(['start', 'pause', 'resume', 'status']);
const request = z.strictObject({
	actor: id,
	account: id,
	task: id,
	host: id,
	correlation: id,
	run: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}#[1-9]\d{0,18}$/),
	action
});
type Intent = z.infer<typeof request>;
export type Authority = Omit<Intent, 'action'> & {
	allowed: readonly Intent['action'][];
	online: boolean;
	state: 'ready' | 'running' | 'paused' | 'stalled';
	position: number;
};
type Host = (intent: Readonly<Intent & { position: number }>) => Promise<unknown>;
const receipt = request.extend({
	position: z.number().int().nonnegative(),
	state: z.enum(['running', 'paused', 'stalled', 'failed'])
});
const required = { start: ['ready'], pause: ['running'], resume: ['paused', 'stalled'] } as const;
const success = { start: 'running', pause: 'paused', resume: 'running' } as const;

/** Authority comes from the authenticated handler and current run, never from the body.
 * Only the bound host adapter may supply a receipt. It owns IO and correlation deduplication.
 */
export async function AgentsServerFactory(body: unknown, scope: Authority, host: Host) {
	const parsed = request.safeParse(body);
	if (!parsed.success) return { status: 'denied' } as const;
	const intent = parsed.data;
	const { actor, account, task, run, action, position } = { ...intent, position: scope.position };
	if (
		actor !== scope.actor ||
		account !== scope.account ||
		task !== scope.task ||
		run !== scope.run ||
		intent.host !== scope.host ||
		intent.correlation !== scope.correlation ||
		!run.startsWith(scope.host + '#') ||
		!scope.allowed.includes(action) ||
		!Number.isSafeInteger(position) ||
		position < 0
	)
		return { status: 'denied' } as const;
	if (action !== 'status' && !required[action].some((state) => state === scope.state))
		return { status: 'denied' } as const;
	if (!scope.online)
		return { status: 'waiting-for-computer', host: scope.host, run, position } as const;
	if (scope.state === 'stalled' && action === 'status')
		return { status: 'stalled', run, position } as const;
	try {
		const result = receipt.safeParse(await host(Object.freeze({ ...intent, position })));
		if (!result.success || !matches(intent, result.data, position))
			return { status: 'unconfirmed' } as const;
		return { status: result.data.state, run, position: result.data.position } as const;
	} catch {
		return { status: 'unavailable' } as const;
	}
}

function matches(intent: Intent, result: z.infer<typeof receipt>, position: number) {
	return (
		request.keyof().options.every((key) => result[key] === intent[key]) &&
		result.position >= position &&
		(intent.action === 'status' ||
			result.state === 'failed' ||
			result.state === 'stalled' ||
			result.state === success[intent.action])
	);
}

const control = z.strictObject({
	method: z.enum(['pauseRun', 'resumeRun', 'runStatus']),
	requestId: z.string().uuid(),
	input: z.strictObject({ runId: request.shape.run })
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

/** Existing executors keep their original start protocol. New controls require a scoped executor. */
export async function agentControl(port: HubAgentPort, input: Execution, requestId: unknown) {
	const action = actions.get(input.method);
	if (!action || (action === 'start' && !port.runScope)) return null;
	if (!port.runScope || typeof requestId !== 'string')
		return hubHttp({ error: 'executor-offline' }, 503);
	const scope = await port.runScope(input, requestId);
	if (!scope) return hubHttp({ error: 'forbidden' }, 403);
	const run = action === 'start' ? scope.run : (input.payload as { runId: string }).runId;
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
	const result = await AgentsServerFactory(body, scope, async (intent) => {
		if (scope.receipt !== undefined) return scope.receipt;
		return dispatchOnce(port, input, intent);
	});
	if (result.status === 'denied') return hubHttp({ error: 'forbidden' }, 403);
	if (result.status === 'unconfirmed' || result.status === 'unavailable')
		return hubHttp(result, 502);
	if (result.status === 'waiting-for-computer') return hubHttp(result, 202);
	if (result.status === 'failed') return hubHttp(result, 409);
	return hubHttp({ ...result, runId: run });
}

// Coalesce concurrent requests on this executor. Durable replay belongs to its receipt store.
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
	const key = JSON.stringify([intent.actor, intent.account, intent.correlation]);
	const fingerprint = JSON.stringify([intent, input.payload]);
	const active = requests.get(key);
	if (active) return active.fingerprint === fingerprint ? active.reply : null;
	const reply = port.execute({ ...input, intent }).finally(() => requests.delete(key));
	requests.set(key, { fingerprint, reply });
	return reply;
}
