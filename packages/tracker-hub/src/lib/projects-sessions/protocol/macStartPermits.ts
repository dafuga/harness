import { jobResult, recordJobResult } from '../store/jobFence';
import type { JobInput, JobStore, MacAuth, MacLease } from '../store/jobFence.types';
import { alreadyStarted } from '../store/startPermits';
import type {
	MacStartPermitItem,
	MacStartPermitOutcome,
	MacStartPermitRequest,
	MacStartPollReply,
	MacStartResultReply,
	PendingMacStartPermit
} from './macStartPermits.types';

const defaultPermitTimeoutMs = 1500;
const defaultPollWaitMs = 15000;
const maxPollWaitMs = 25000;

/** Relays signed start permit requests to the leased Mac while enforcing fenced receipts in SQLite. */
export class MacStartPermitRelay {
	readonly #pending = new Map<string, PendingMacStartPermit>();
	readonly #pollers = new Set<() => void>();

	async requestPermit(store: JobStore, req: MacStartPermitRequest): Promise<MacStartPermitOutcome> {
		const check = precheckPermit(store, req);
		if (typeof check === 'string') return check;
		const timeout = Math.min(req.timeoutMs ?? defaultPermitTimeoutMs, check.remaining);
		if (timeout <= 0 || req.signal?.aborted) return 'denied';
		const outcome = await this.enqueue(req, check.lease, timeout);
		return store.isRevoked(req.callerKey) ? 'revoked' : outcome;
	}

	async poll(
		store: JobStore,
		peer: string,
		input: JobInput,
		signal?: AbortSignal
	): Promise<MacStartPollReply> {
		const auth = parseMacAuth(peer, input);
		if (!auth) return { active: false, requests: [] };
		const first = takeReady(this.#pending, store, auth);
		if (!first || first.requests.length > 0) return toPollReply(first);
		const waitMs = Math.min(boundedWait(input.waitMs), first.remaining);
		if (waitMs > 0 && !signal?.aborted) await waitForWork(this.#pollers, waitMs, signal);
		return toPollReply(takeReady(this.#pending, store, auth));
	}

	submitResult(store: JobStore, peer: string, input: JobInput): MacStartResultReply {
		const parsed = parseResultInput(peer, input);
		if (!parsed) return { accepted: false, allowed: false, reason: 'invalid' };
		const outcome = store.jobs.runMac('starts', parsed.auth, (sql) =>
			applyResult(this.#pending, store, sql, parsed)
		);
		return outcome ?? { accepted: false, allowed: false, reason: 'stale' };
	}

	invalidate(job: string): void {
		if (job !== 'starts') return;
		const entries = [...this.#pending.values()];
		this.#pending.clear();
		for (const entry of entries) entry.resolve('denied');
		this.wakePollers();
	}

	private enqueue(
		req: MacStartPermitRequest,
		lease: MacLease,
		timeoutMs: number
	): Promise<MacStartPermitOutcome> {
		return new Promise((resolve) => {
			const operation = crypto.randomUUID();
			const finish = (outcome: MacStartPermitOutcome) => {
				clearTimeout(timer);
				req.signal?.removeEventListener('abort', onAbort);
				this.#pending.delete(operation);
				resolve(outcome);
			};
			const onAbort = () => finish('denied');
			const timer = setTimeout(onAbort, timeoutMs);
			req.signal?.addEventListener('abort', onAbort, { once: true });
			this.#pending.set(operation, {
				operation,
				scope: req.scope,
				id: req.id,
				token: req.token,
				peer: req.peer,
				owner: lease.holder,
				generation: lease.generation,
				callerKey: req.callerKey,
				dispatched: false,
				resolve: finish
			});
			this.wakePollers();
		});
	}

	private wakePollers(): void {
		for (const wake of [...this.#pollers]) wake();
	}
}

function toPollReply(
	batch: { requests: MacStartPermitItem[]; remaining: number } | undefined
): MacStartPollReply {
	return batch ? { active: true, requests: batch.requests } : { active: false, requests: [] };
}

function takeReady(pending: Map<string, PendingMacStartPermit>, store: JobStore, auth: MacAuth) {
	return store.jobs.runMac('starts', auth, (_sql, now, lease) => {
		const requests: MacStartPermitItem[] = [];
		for (const entry of pending.values()) {
			if (entry.dispatched || entry.owner !== auth.owner || entry.generation !== auth.generation)
				continue;
			entry.dispatched = true;
			const { operation, scope, id, token, peer } = entry;
			requests.push({ operation, scope, id, token, peer });
		}
		return { requests, remaining: Math.max(0, lease.expires - now) };
	});
}

function applyResult(
	pending: Map<string, PendingMacStartPermit>,
	store: JobStore,
	sql: SqlStorage,
	{ auth, operation, allowed }: { auth: MacAuth; operation: string; allowed: boolean }
): MacStartResultReply {
	const entry = pending.get(operation);
	if (
		!entry ||
		!entry.dispatched ||
		entry.owner !== auth.owner ||
		entry.generation !== auth.generation
	)
		return { accepted: false, allowed: false, reason: 'replay' };
	pending.delete(operation);
	if (store.isRevoked(entry.callerKey)) {
		entry.resolve('revoked');
		return { accepted: false, allowed: false, reason: 'revoked' };
	}
	const granted = allowed && commitStartReceipt(sql, entry);
	entry.resolve(granted ? 'granted' : 'denied');
	return { accepted: true, allowed: granted };
}

function waitForWork(
	pollers: Set<() => void>,
	timeoutMs: number,
	signal?: AbortSignal
): Promise<void> {
	return new Promise((resolve) => {
		const done = () => {
			pollers.delete(done);
			clearTimeout(timer);
			signal?.removeEventListener('abort', done);
			resolve();
		};
		const timer = setTimeout(done, timeoutMs);
		pollers.add(done);
		signal?.addEventListener('abort', done, { once: true });
	});
}

function precheckPermit(
	store: JobStore,
	req: MacStartPermitRequest
): MacStartPermitOutcome | { lease: MacLease; remaining: number } {
	if (store.isRevoked(req.callerKey)) return 'revoked';
	const checked = store.jobs.readMac('starts', (sql, now, lease) => {
		if (alreadyStarted(sql, req.id, req.token)) return 'denied' as const;
		const key = JSON.stringify([req.scope === 'due' ? 'due' : 'start', req.id, req.token]);
		if (jobResult(sql, 'starts', key) !== undefined) return 'denied' as const;
		if (req.scope === 'automatic' && wrongDueOwner(sql, req, lease.generation))
			return 'denied' as const;
		return { lease, remaining: Math.max(0, lease.expires - now) };
	});
	return checked ?? 'denied';
}

function wrongDueOwner(sql: SqlStorage, req: MacStartPermitRequest, generation: number): boolean {
	const dueOwner = jobResult(sql, 'starts', JSON.stringify(['due', req.id, req.token]));
	return dueOwner !== undefined && dueOwner !== JSON.stringify([generation, req.peer]);
}

function commitStartReceipt(sql: SqlStorage, entry: PendingMacStartPermit): boolean {
	if (alreadyStarted(sql, entry.id, entry.token)) return false;
	const reservation = JSON.stringify(['due', entry.id, entry.token]);
	const assigned = JSON.stringify([entry.generation, entry.peer]);
	if (entry.scope === 'due')
		return recordJobResult(sql, 'starts', reservation, assigned) === undefined;
	const dueOwner = jobResult(sql, 'starts', reservation);
	if (dueOwner !== undefined && dueOwner !== assigned) return false;
	return (
		recordJobResult(sql, 'starts', JSON.stringify(['start', entry.id, entry.token]), entry.peer) ===
		undefined
	);
}

function parseMacAuth(peer: string, input: JobInput): MacAuth | undefined {
	const { owner, generation } = input;
	if (typeof owner !== 'string' || !owner.trim()) return undefined;
	if (typeof generation !== 'number' || !Number.isInteger(generation) || generation <= 0) return;
	return { peer, owner, generation };
}

function parseResultInput(peer: string, input: JobInput) {
	const auth = parseMacAuth(peer, input);
	const { operation, allowed } = input;
	if (!auth || typeof operation !== 'string' || !operation.trim() || typeof allowed !== 'boolean')
		return;
	return { auth, operation, allowed };
}

function boundedWait(value: unknown): number {
	return typeof value === 'number' && Number.isFinite(value)
		? Math.max(0, Math.min(maxPollWaitMs, Math.floor(value)))
		: defaultPollWaitMs;
}
