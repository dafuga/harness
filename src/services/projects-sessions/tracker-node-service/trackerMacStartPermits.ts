// @harness-uid u_gvqtr5mdwv
import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import { createTrackerSpokeRequester } from '../TrackerSpokeSyncService';
import type { LeaseTerm, Link } from './trackerMacStartPermits.types';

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
						body: JSON.stringify({ owner, generation, waitMs: 15_000 })
					},
					25_000
				)
			);
			if (!reply.active) return;
			await answerRequests(runtime, send, { owner, generation, term }, reply.requests);
		} catch (error) {
			if (term.signal.aborted || !term.valid()) return;
			onError('starts-relay', error);
			await delay(250, undefined, { signal: term.signal }).catch(() => {});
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
			4_000
		);
	}
}

export const jobDecision = z.object({
	allowed: z.boolean(),
	generation: z.int().nonnegative(),
	expiresAt: z.int().nonnegative().default(0)
});

/** A signed receipt consumes the same start key as a Worker permit, including after handoff. */
export function recordTrackerStart(
	data: TrackerNativeRuntimeService,
	link: Link,
	owner: string,
	term: LeaseTerm
) {
	const generation = term.grants.get('starts');
	return async (id: string, token: string, signal: AbortSignal) => {
		if (!term.valid() || !generation) return false;
		const lifetime = AbortSignal.any([signal, term.signal]);
		const send = createTrackerSpokeRequester({
			...link,
			store: data.store,
			transport: (request) => link.transport(request, lifetime)
		});
		const operation = JSON.stringify(['start', id, token]);
		const result = data.store.node;
		const job = 'starts';
		const body = JSON.stringify({ job, owner, generation, action: 'record', operation, result });
		const reply = jobDecision.parse(
			await send({ method: 'POST', pathAndQuery: '/sync/job-fence', body }, 4000)
		);
		return reply.allowed && reply.generation === generation && !lifetime.aborted && term.valid();
	};
}
