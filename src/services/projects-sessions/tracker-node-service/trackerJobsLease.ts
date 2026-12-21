// @harness-uid u_gvqtr5mdwv
import { renewalFailure } from './TrackerNodeTransportError';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import { createTrackerSpokeRequester } from '../TrackerSpokeSyncService';
import { jobDecision as decision } from './trackerMacStartPermits';
import { jobFenceTimeoutMs, refreshBudgetMs, settleSecondaryGrants } from './trackerJobsGrants';
import type { Grant, Link, Term } from './trackerJobsLease.types';
export { recordTrackerStart } from './trackerMacStartPermits';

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

const wake = (link: Link, store: TrackerNativeRuntimeService['store'], cursor: number) =>
	store.getMeta('pull_cursor') === String(cursor) && link.interruptPull?.();
const cursorWaits = [50, 150, 300, 500, 1000];

function readCursor(store: TrackerNativeRuntimeService['store'], db_id: string) {
	const value = store.getMeta('pull_cursor');
	if (value === null || store.getMeta('hub_db_id') !== db_id)
		throw new Error('Tracker journal changed');
	return Number(value);
}

const waitCursor = (ms: number, signal: AbortSignal, term?: Term) =>
	delay(ms, undefined, { signal: term?.signal ?? signal }).catch((error: unknown) => {
		if (signal.aborted || !term || term.valid()) throw error;
	});

// A push can beat any request to the hub. Retry cursor denials only after new ops.
async function* cursors(
	store: TrackerNativeRuntimeService['store'],
	db_id: string,
	signal: AbortSignal,
	term?: Term
) {
	let [previous, idle, attempts] = [-1, 0, 0];
	const limit = term ? 18 : cursorWaits.length + 1;
	while (attempts < limit && idle < cursorWaits.length) {
		if (attempts || idle) await waitCursor(cursorWaits[idle], signal, term);
		if (term && !term.valid()) return;
		const cursor = readCursor(store, db_id);
		if (cursor > previous) {
			[previous, idle, attempts] = [cursor, 0, attempts + 1];
			yield cursor;
		} else idle++;
	}
}

/** A denied acquire supplies the generation for the next CAS, never authority to renew. */
function fenceClient(
	{ store }: TrackerNativeRuntimeService,
	link: Link,
	jobs: readonly string[],
	owner: string
) {
	const known = new Map<string, number>();
	return async (signal: AbortSignal, term: Term | undefined, db_id: string) => {
		// Parent shutdown/budget signal only: expiring term timer must not abort its own renewal.
		const transport = (request: Parameters<typeof link.transport>[0]) =>
			link.transport(request, signal);
		const send = createTrackerSpokeRequester({ ...link, store, transport });
		const post = async (job: string) => {
			const held = term?.grants.get(job);
			const generation = held ?? known.get(job) ?? 0;
			const action = held === undefined ? 'acquire' : 'renew';
			const attempt = (cursor: number) => {
				const operation = randomUUID();
				const body = JSON.stringify({ job, action, operation, owner, generation, db_id, cursor });
				return send({ method: 'POST', pathAndQuery: '/sync/job-fence', body }, jobFenceTimeoutMs);
			};
			let retried = false;
			for await (const cursor of cursors(store, db_id, signal, term)) {
				const result = await attempt(cursor).catch((error: unknown) => {
					if (retried || held === undefined || !renewalFailure(error).retry || !term?.valid())
						throw error;
					retried = true;
					return attempt(cursor);
				});
				const reply = decision.parse(result);
				known.set(job, reply.generation);
				if (!reply.allowed) {
					if (reply.generation !== held || !reply.expiresAt) return undefined;
					// A stranded 25s poll can outlive the cursor retry window.
					wake(link, store, cursor);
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
		const settled = await Promise.allSettled(jobs.map(post));
		return [primary, ...settleSecondaryGrants(jobs, settled, signal)];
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
		return !signal.aborted && runtime.spokeConnected() && store.getMeta('hub_db_id') === db;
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
		const bounded = AbortSignal.any([signal, AbortSignal.timeout(refreshBudgetMs)]);
		try {
			const grants = await request(bounded, current, db);
			const deadline = Math.min(started + 30000, ...grants.map((g) => g.expiresAt));
			if (!grants.length || !connected(db, signal) || now() >= deadline) return stop();
			return accept(grants, signal, db, deadline);
		} catch (error) {
			if (!signal.aborted)
				console.error(
					'tracker: jobs refresh failed',
					renewalFailure(error).reason,
					now() - started
				);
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
			const next = performance.now() + 10_000;
			const term = await lease.refresh(signal);
			if (previous !== term) {
				await work;
				previous = term;
				if (term?.valid()) work = start(term).catch(onError).finally(term.abort);
			}
			await delay(Math.max(250, next - performance.now()), undefined, { signal }).catch(() => {});
		}
	} finally {
		lease.stop();
		await work;
	}
}
