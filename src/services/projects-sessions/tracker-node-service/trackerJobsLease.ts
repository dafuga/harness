// @harness-uid u_gvqtr5mdwv
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import type { TrackerNativeRuntimeOptions } from '../TrackerNativeRuntimeService.types';
import { createTrackerSpokeRequester } from '../TrackerSpokeSyncService';

export const macJobs = [
	'starts',
	'claims',
	'landing',
	'chief',
	'reviews',
	'drafts',
	'web-push',
	'reminders',
	'ignore-expiry',
	'recurring',
	'backup',
	'model-status',
	'phone-replica'
] as const;
const decision = z.object({
	allowed: z.boolean(),
	generation: z.int().nonnegative(),
	expiresAt: z.int().nonnegative().default(0)
});

type Link = NonNullable<TrackerNativeRuntimeOptions['links']>[number];
type Term = ReturnType<typeof incarnation>;
type Grant = { job: string; generation: number; expiresAt: number };

/** A denied acquire supplies the generation for the next CAS, never authority to renew. */
function fenceClient(
	{ store }: TrackerNativeRuntimeService,
	link: Link,
	jobs: readonly string[],
	owner: string
) {
	const known = new Map<string, number>();
	const lastGeneration = (job: string) => known.get(job) ?? 0;

	return async (signal: AbortSignal, term: Term | undefined, db_id: string) => {
		const transport = (request: Parameters<typeof link.transport>[0]) =>
			link.transport(request, signal);
		const send = createTrackerSpokeRequester({ ...link, store, transport });
		// A push can beat any request to the hub. Retry only with newly applied ops.
		async function* cursors() {
			let previous = -1;
			for (const wait of [0, 50, 150, 300, 500, 1000]) {
				if (wait) await delay(wait, undefined, { signal });
				if (term && !term.valid()) return;
				const value = store.getMeta('pull_cursor');
				if (value === null || store.getMeta('hub_db_id') !== db_id)
					throw new Error('Tracker journal changed');
				const cursor = Number(value);
				if (cursor <= previous) continue;
				previous = cursor;
				yield cursor;
			}
		}
		const post = async (job: string) => {
			const held = term?.grants.get(job);
			const generation = held ?? lastGeneration(job);
			const action = held === undefined ? 'acquire' : 'renew';
			for await (const cursor of cursors()) {
				const operation = randomUUID();
				const body = JSON.stringify({ job, action, operation, owner, generation, db_id, cursor });
				const reply = decision.parse(
					await send({ method: 'POST', pathAndQuery: '/sync/job-fence', body }, 4000)
				);
				known.set(job, reply.generation);
				if (!reply.allowed) {
					if (reply.generation !== held || !reply.expiresAt) return undefined;
					continue;
				}
				if (reply.generation !== generation + Number(action === 'acquire'))
					throw new Error('Invalid Tracker jobs generation');
				return { job, ...reply };
			}
			return undefined;
		};
		const primary = await post('mac-supervisor');
		if (!primary) return [];
		return [primary, ...(await Promise.all(jobs.map(post))).filter((g) => g !== undefined)];
	};
}

function sameGrants(held: ReadonlyMap<string, number>, grants: Grant[]) {
	return held.size === grants.length && grants.every((g) => held.get(g.job) === g.generation);
}

export function trackerJobsLease(
	runtime: TrackerNativeRuntimeService,
	link: Link,
	now = Date.now,
	jobs: readonly string[] = macJobs
) {
	const { store } = runtime;
	const owner = randomUUID();
	const request = fenceClient(runtime, link, jobs, owner);
	let current: Term | undefined;
	function connected(db: string, signal: AbortSignal) {
		const status = runtime.spokeStatus();
		return (
			!signal.aborted &&
			'connected' in status &&
			status.connected &&
			store.getMeta('hub_db_id') === db
		);
	}
	function stop() {
		current?.abort();
		current = undefined;
		return undefined;
	}
	async function refresh(signal: AbortSignal) {
		const db = store.getMeta('hub_db_id');
		if (!db || !connected(db, signal)) return stop();
		const started = now();
		try {
			const grants = await request(signal, current, db);
			const deadline = Math.min(started + 30000, ...grants.map((g) => g.expiresAt));
			if (!grants.length || !connected(db, signal) || now() >= deadline) return stop();
			return accept(grants, signal, db, deadline);
		} catch {
			return stop();
		}
	}
	function accept(grants: Grant[], signal: AbortSignal, db: string, deadline: number) {
		if (current && !current.valid()) return stop();
		if (current && !sameGrants(current.grants, grants)) stop();
		current ??= incarnation(new Map(grants.map((g) => [g.job, g.generation])), now, signal, () =>
			connected(db, signal)
		);
		current.renew(deadline);
		return current;
	}
	return { refresh, stop, owner };
}

function incarnation(
	grants: ReadonlyMap<string, number>,
	now: () => number,
	parent: AbortSignal,
	connected: () => boolean
) {
	const controller = new AbortController();
	const signal = AbortSignal.any([controller.signal, parent]);
	const abort = () => controller.abort();
	let deadline = 0;
	let timer: ReturnType<typeof setTimeout>;
	signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
	return {
		grants,
		signal,
		abort,
		valid() {
			if (now() >= deadline || !connected()) abort();
			return !signal.aborted;
		},
		renew(until: number) {
			deadline = until;
			clearTimeout(timer);
			timer = setTimeout(abort, Math.max(0, until - now()));
		}
	};
}

export async function runTrackerJobs(
	lease: ReturnType<typeof trackerJobsLease>,
	signal: AbortSignal,
	start: (term: Term) => Promise<void>,
	onError: (error: unknown) => void
) {
	let work: Promise<void> | undefined;
	let previous: Term | undefined;
	try {
		while (!signal.aborted) {
			const term = await lease.refresh(signal);
			if (previous !== term) {
				await work;
				previous = term;
				if (term?.valid()) work = start(term).catch(onError).finally(term.abort);
			}
			await delay(10000, undefined, { signal }).catch(() => {});
		}
	} finally {
		lease.stop();
		await work;
	}
}

/** A signed receipt consumes the same start key as a Worker permit, including after handoff. */
export function recordTrackerStart(
	data: TrackerNativeRuntimeService,
	link: Link,
	owner: string,
	term: Term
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
		const reply = decision.parse(
			await send({ method: 'POST', pathAndQuery: '/sync/job-fence', body }, 4000)
		);
		return reply.allowed && reply.generation === generation && !lifetime.aborted && term.valid();
	};
}
