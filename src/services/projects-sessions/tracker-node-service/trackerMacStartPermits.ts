// @harness-uid u_gvqtr5mdwv
import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import { createTrackerSpokeRequester } from '../TrackerSpokeSyncService';
import type { LeaseTerm, Link, TrackerStartRecordOutcome } from './trackerMacStartPermits.types';

export type { TrackerStartRecordOutcome };

const permitItem = z.object({
	operation: z.string().min(1),
	scope: z.enum(['due', 'automatic']),
	id: z.string().min(1),
	token: z.string().min(1),
	peer: z.string().min(1)
});

const pollReply = z.object({
	active: z.boolean(),
	requests: z.array(permitItem)
});

const pollWaitMs = 2_000;
const pollTimeoutMs = 4_000;
const resultTimeoutMs = 2_500;
const startRecordTimeoutMs = 2_500;
const pollRetryDelayMs = 1_000;

/** Long-polls the hub for signed start permit requests and replies with fenced native decisions. */
export async function runMacStartPermits(
	data: TrackerNativeRuntimeService,
	runtime: TrackerNativeRuntimeService,
	{ link, owner, term }: { link: Link; owner: string; term: LeaseTerm },
	onError: (name: string, error: unknown) => void
): Promise<void> {
	const generation = term.grants.get('starts');
	if (!generation || (!runtime.permitDue && !runtime.permitAutomatic)) return;
	const send = createTrackerSpokeRequester({
		...link,
		store: data.store,
		transport: (request) => link.transport(request, term.signal)
	});
	while (!term.signal.aborted && term.valid()) {
		try {
			const reply = pollReply.parse(
				await send(
					{
						method: 'POST',
						pathAndQuery: '/sync/starts/poll',
						body: JSON.stringify({ owner, generation, waitMs: pollWaitMs })
					},
					pollTimeoutMs
				)
			);
			if (!reply.active) return;
			await answerRequests(runtime, send, { owner, generation, term }, reply.requests);
		} catch (error) {
			if (term.signal.aborted || !term.valid()) return;
			onError('starts-relay', error);
			await delay(pollRetryDelayMs, undefined, { signal: term.signal }).catch(() => {});
		}
	}
}

async function answerRequests(
	runtime: TrackerNativeRuntimeService,
	send: ReturnType<typeof createTrackerSpokeRequester>,
	{ owner, generation, term }: { owner: string; generation: number; term: LeaseTerm },
	requests: readonly z.infer<typeof permitItem>[]
): Promise<void> {
	for (const request of requests) {
		if (term.signal.aborted || !term.valid()) return;
		const allowed =
			request.scope === 'due'
				? runtime.permitDue?.(request.id, request.token, request.peer) === true
				: runtime.permitAutomatic?.() === true;
		if (term.signal.aborted || !term.valid()) return;
		await send(
			{
				method: 'POST',
				pathAndQuery: '/sync/starts/result',
				body: JSON.stringify({ owner, generation, operation: request.operation, allowed })
			},
			resultTimeoutMs
		);
	}
}

export const jobDecision = z.object({
	allowed: z.boolean(),
	generation: z.int().nonnegative(),
	expiresAt: z.int().nonnegative().default(0),
	result: z.string().optional()
});

function startReceiptOperation(id: string, token: string, attempt = 1): string {
	return attempt > 1
		? JSON.stringify(['start', id, token, attempt])
		: JSON.stringify(['start', id, token]);
}

/**
 * A signed receipt consumes the same start key as a Worker permit for attempt 1,
 * while attempt > 1 uses attempt-level idempotency so bounded fallbacks reusing auto_token succeed once.
 */
export function recordTrackerStartOutcome(
	data: TrackerNativeRuntimeService,
	link: Link,
	owner: string,
	term: LeaseTerm
) {
	const generation = term.grants.get('starts');
	return async (
		id: string,
		token: string,
		signal: AbortSignal,
		attempt = 1
	): Promise<TrackerStartRecordOutcome> => {
		if (!term.valid() || !generation)
			return { status: 'denied', reason: 'starts lease is no longer valid' };
		const lifetime = AbortSignal.any([signal, term.signal]);
		const send = createTrackerSpokeRequester({
			...link,
			store: data.store,
			transport: (request) => link.transport(request, lifetime)
		});
		const operation = startReceiptOperation(id, token, attempt);
		const result = data.store.node;
		const body = JSON.stringify({
			job: 'starts',
			owner,
			generation,
			action: 'record',
			operation,
			result
		});
		const reply = jobDecision.parse(
			await send({ method: 'POST', pathAndQuery: '/sync/job-fence', body }, startRecordTimeoutMs)
		);
		return classifyStartReply(reply, { generation, result, lifetime, term });
	};
}

function classifyStartReply(
	reply: z.infer<typeof jobDecision>,
	context: { generation: number; result: string; lifetime: AbortSignal; term: LeaseTerm }
): TrackerStartRecordOutcome {
	const { generation, result, lifetime, term } = context;
	if (lifetime.aborted || !term.valid())
		return { status: 'denied', reason: 'starts lease lost during receipt' };
	if (reply.generation !== generation)
		return { status: 'denied', reason: 'starts lease generation changed' };
	if (reply.allowed) return { status: 'allowed', generation, result: reply.result ?? result };
	if (reply.result !== undefined)
		return { status: 'duplicate', generation, recordedBy: reply.result };
	return { status: 'denied', reason: 'starts lease expired or unauthorized on hub' };
}

/** A signed receipt consumes the same start key as a Worker permit, including after handoff. */
export function recordTrackerStart(
	data: TrackerNativeRuntimeService,
	link: Link,
	owner: string,
	term: LeaseTerm
) {
	const record = recordTrackerStartOutcome(data, link, owner, term);
	return async (id: string, token: string, signal: AbortSignal, attempt = 1) =>
		(await record(id, token, signal, attempt)).status === 'allowed';
}
