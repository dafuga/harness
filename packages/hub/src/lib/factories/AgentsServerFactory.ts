import { confirmReceipt } from '@dafuga01/factory-runtime/modules/confirmReceipt';
import { z } from 'zod';
import type {
	AgentAction,
	AgentAuthority,
	AgentFactoryOutcome,
	AgentHostPort,
	AgentIntent,
	AgentLiveStatus,
	AgentMachineRecord,
	AgentRunFeedEvent,
	AgentRunRecord
} from './AgentsServerFactory.types';

const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:@-]{0,127}$/);
const hostId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/);
const runId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}#[1-9]\d{0,18}$/);
const safePosition = z.number().int().nonnegative().refine(Number.isSafeInteger);
const actionSchema = z.enum(['start', 'pause', 'resume', 'status']);

const requestSchema = z.strictObject({
	actor: id,
	account: id,
	task: id,
	host: hostId,
	correlation: id,
	run: runId,
	action: actionSchema
});

const receiptStates = ['running', 'paused', 'stalled', 'failed'] as const;
const confirmAgent = confirmReceipt({ outcomes: receiptStates });
const receiptSchema = requestSchema.extend({
	position: safePosition,
	state: z.enum(receiptStates)
});

const controlSchema = z.strictObject({
	method: z.enum(['pauseRun', 'resumeRun', 'runStatus']),
	requestId: z.string().uuid(),
	input: z.strictObject({ runId, position: safePosition.optional() })
});

const requiredStates = {
	start: ['ready'],
	pause: ['running'],
	resume: ['paused', 'stalled']
} as const;
const successState = { start: 'running', pause: 'paused', resume: 'running' } as const;
const scopeKeys = ['actor', 'account', 'task', 'host', 'run', 'correlation'] as const;
const intentKeys = [...scopeKeys, 'action'] as const;

/**
 * Pure scoped guard and receipt verifier for AgentsServerFactory.
 * Authority comes from the authenticated handler and current run, never from the body.
 * Only the bound host adapter owns IO and correlation deduplication.
 */
export async function runAgentsServerFactory(
	body: unknown,
	scope: AgentAuthority,
	host: AgentHostPort
): Promise<AgentFactoryOutcome> {
	const parsed = requestSchema.safeParse(body);
	if (!parsed.success || !scopeMatches(parsed.data, scope)) return { status: 'denied' };
	const intent = parsed.data;
	if (scope.receipt !== undefined) return verifyReceipt(intent, scope.receipt, 0);
	const blocked = guardDispatch(intent, scope);
	if (blocked) return blocked;
	try {
		const raw = await host(Object.freeze({ ...intent, position: scope.position }));
		return verifyReceipt(intent, raw, scope.position);
	} catch {
		return { status: 'unavailable' };
	}
}

export const AgentsServerFactory = runAgentsServerFactory;

/** Validates scoped control payloads (pauseRun, resumeRun, runStatus). */
export function controlPayload(body: unknown) {
	return controlSchema.safeParse(body).data?.input;
}

/** Pure projection of authorized runs, run_feed and machines without sample fallback. */
export function projectAgentLiveStatus(
	scope: Pick<AgentAuthority, 'actor' | 'account' | 'task' | 'host' | 'run'>,
	sources: {
		readonly runs: readonly AgentRunRecord[];
		readonly runFeed: readonly AgentRunFeedEvent[];
		readonly machines: readonly AgentMachineRecord[];
	}
): AgentLiveStatus {
	const run = sources.runs.find(
		(row) =>
			row.actor === scope.actor &&
			row.account === scope.account &&
			row.task === scope.task &&
			row.host === scope.host &&
			row.run === scope.run
	);
	if (!run) {
		return { status: 'missing', host: scope.host, run: scope.run, position: null };
	}
	const machine = sources.machines.find((row) => row.host === scope.host);
	const latest = latestFeedEvent(sources.runFeed, scope.run);
	const position = latest && latest.position >= run.position ? latest.position : run.position;
	const state = latest && latest.position >= run.position ? latest.state : run.state;
	const status = machine?.asleep ? 'waiting-for-computer' : state;
	return {
		status,
		host: scope.host,
		run: scope.run,
		position,
		...(machine?.lastSeenAt ? { lastSeenAt: machine.lastSeenAt } : {})
	};
}

function latestFeedEvent(events: readonly AgentRunFeedEvent[], targetRun: string) {
	let best: AgentRunFeedEvent | undefined;
	for (const event of events) {
		if (event.run !== targetRun || !Number.isSafeInteger(event.position) || event.position < 0)
			continue;
		if (!best || event.position >= best.position) best = event;
	}
	return best;
}

function scopeMatches(intent: AgentIntent, scope: AgentAuthority): boolean {
	return (
		scopeKeys.every((key) => intent[key] === scope[key]) &&
		intent.run.startsWith(`${scope.host}#`) &&
		scope.allowed.includes(intent.action) &&
		Number.isSafeInteger(scope.position) &&
		scope.position >= 0
	);
}

function guardDispatch(intent: AgentIntent, scope: AgentAuthority): AgentFactoryOutcome | null {
	if (intent.action !== 'status' && !allowsTransition(intent.action, scope.state)) {
		return { status: 'denied' };
	}
	if (!scope.online) {
		return {
			status: 'waiting-for-computer',
			host: scope.host,
			run: intent.run,
			position: scope.position
		};
	}
	if (scope.state === 'stalled' && intent.action === 'status') {
		return { status: 'stalled', run: intent.run, position: scope.position };
	}
	return null;
}

function allowsTransition(action: Exclude<AgentAction, 'status'>, state: AgentAuthority['state']) {
	return requiredStates[action].some((allowed) => allowed === state);
}

function verifyReceipt(
	intent: AgentIntent,
	raw: unknown,
	minPosition: number
): AgentFactoryOutcome {
	const result = confirmAgent(raw, {
		parse: (value) => receiptSchema.safeParse(value).data,
		match: (receipt) => (matchesReceipt(intent, receipt, minPosition) ? receipt.state : undefined)
	});
	if (!result.confirmed) return { status: 'unconfirmed' };
	return { status: result.outcome, run: intent.run, position: result.receipt.position };
}

function matchesReceipt(
	intent: AgentIntent,
	result: z.infer<typeof receiptSchema>,
	minPosition: number
): boolean {
	return (
		intentKeys.every((key) => result[key] === intent[key]) &&
		result.position >= minPosition &&
		(intent.action === 'status' ||
			result.state === 'failed' ||
			result.state === 'stalled' ||
			result.state === successState[intent.action])
	);
}

export type {
	AgentAction,
	AgentAuthority,
	AgentFactoryOutcome,
	AgentHostPort,
	AgentIntent,
	AgentLiveStatus,
	AgentMachineRecord,
	AgentReceipt,
	AgentReceiptState,
	AgentRunFeedEvent,
	AgentRunRecord,
	AgentRunState
} from './AgentsServerFactory.types';
