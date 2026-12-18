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
type Grant = { job: string; generation: number; expiresAt: number };

/** A denied acquire supplies the generation for the next CAS, never authority to renew. */
function fenceClient(
	runtime: TrackerNativeRuntimeService,
	link: Link,
	jobs: readonly string[],
	owner: string
) {
	const { store } = runtime;
	const known = new Map<string, number>();

	return async (
		signal: AbortSignal,
		held: ReadonlyMap<string, number>,
		db_id: string,
		cursor: number
	) => {
		const transport = (request: Parameters<typeof link.transport>[0]) =>
			link.transport(request, signal);
		const send = createTrackerSpokeRequester({ ...link, store, transport });
		const post = async (job: string) => {
			const generation = held.get(job) ?? known.get(job) ?? 0;
			const action = held.has(job) ? 'renew' : 'acquire';
			const body = JSON.stringify({
				job,
				action,
				operation: randomUUID(),
				owner,
				generation,
				db_id,
				cursor
			});
			const reply = decision.parse(
				await send({ method: 'POST', pathAndQuery: '/sync/job-fence', body }, 4000)
			);
			known.set(job, reply.generation);
			if (!reply.allowed) return undefined;
			if (reply.generation !== generation + Number(action === 'acquire'))
				throw new Error('Invalid Tracker jobs generation');
			return { job, ...reply };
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
	let current: ReturnType<typeof incarnation> | undefined;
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
		const cursor = store.getMeta('pull_cursor');
		if (!db || cursor === null || !connected(db, signal)) return stop();
		const started = now();
		try {
			const held = current ? current.grants : new Map<string, number>();
			const grants = await request(signal, held, db, Number(cursor));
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
	start: (term: ReturnType<typeof incarnation>) => Promise<void>,
	onError: (error: unknown) => void
) {
	let work: Promise<void> | undefined;
	let previous: ReturnType<typeof incarnation> | undefined;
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
	term: ReturnType<typeof incarnation>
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
		const body = JSON.stringify({
			job: 'starts',
			owner,
			generation,
			action: 'record',
			operation,
			result: data.store.node
		});
		const reply = decision.parse(
			await send({ method: 'POST', pathAndQuery: '/sync/job-fence', body }, 4000)
		);
		return reply.allowed && reply.generation === generation && !lifetime.aborted && term.valid();
	};
}
