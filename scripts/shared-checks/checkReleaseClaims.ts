import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { ResourceSnapshot } from '../../src/core/execution-runtimes/resourceTypes';
import {
	activeClaimMessage,
	claimRefPrefix,
	clearReleaseClaims,
	makeClaimLease,
	patiently,
	pushClaim,
	renewalBatch,
	readClaimEntries
} from './checkClaimRefs';
import type {
	ClaimLease,
	ClaimOptions,
	ClaimStatus,
	ReleaseClaims,
	ReleaseShard
} from './checkRelease.types';
import { peerProgress } from './checkStall';
import { localCheckNode } from './checkScheduling';
import type { CandidateTree } from './sharedCheck.types';

export { clearReleaseClaims };

const pollMs = 3_000;
/** A new part needs this long before its work shows in the measured load. */
const settleMs = 15_000;
/** Unrenewed part claims expire after this window so a surviving computer can take them over. */
const defaultLeaseMs = 90_000;
const defaultRenewMs = 30_000;
/** One part reserves 2 GiB, and 8 GiB stay free for whoever uses this computer. */
const roomBytes = 10 * 2 ** 30;

async function hasHostRoom(
	snapshot: () => Promise<ResourceSnapshot>,
	running: number,
	settled: boolean
): Promise<boolean> {
	if (!settled) return false;
	const sample = await snapshot();
	if (sample.status !== 'available' || sample.memoryPressure === 'critical') return false;
	// Always keep one part going, so a busy computer is slow rather than stuck.
	if (running === 0) return true;
	const spare = sample.cpuAvailableCores - sample.usableCores * 0.1;
	const fits = spare >= 1.5 && sample.memoryAvailableBytes >= roomBytes;
	return fits && running < sample.usableCores * 0.75;
}

export function releaseClaims(
	{ repo, share }: CandidateTree,
	snapshot: () => Promise<ResourceSnapshot>,
	options: ClaimOptions = {}
): ReleaseClaims {
	if (!share || !/^[0-9a-f-]{36}$/.test(share)) throw new Error('Invalid shared release ID.');
	const refs = claimRefPrefix + share + '/';
	const leaseMs = options.leaseMs ?? defaultLeaseMs;
	const renewMs = options.renewMs ?? defaultRenewMs;
	const now = options.now ?? Date.now;
	const parsed = new Map<string, { done: boolean; expires: number }>();
	const batch = renewalBatch(repo);
	const expired = new Map<string, string>();
	let startedAt = 0;

	const status = async (): Promise<ClaimStatus> => {
		const taken = new Set<string>();
		const done = new Set<string>();
		expired.clear();
		const current = now();
		for (const [oid, ref] of await readClaimEntries(repo, refs, parsed)) {
			const part = ref.slice(refs.length);
			const info = parsed.get(oid);
			if (!info || info.done || info.expires > current) {
				taken.add(part);
				if (info?.done) done.add(part);
			} else expired.set(part, oid);
		}
		return { taken, done };
	};

	return {
		pollMs: options.pollMs,
		taken: async () => (await status()).taken,
		status,
		claim: async (part): Promise<boolean | ClaimLease> => {
			const node = localCheckNode();
			const owner = randomUUID();
			const ref = refs + part;
			const expires = now() + leaseMs;
			const msg = activeClaimMessage(node, owner, expires);
			const oid = await pushClaim(repo, ref, expired.get(part) ?? '', msg);
			if (!oid) return false;
			parsed.set(oid, { done: false, expires });
			expired.delete(part);
			startedAt = now();
			return makeClaimLease(repo, ref, oid, { batch, node, owner, leaseMs, renewMs, now, parsed });
		},
		room: (running) => hasHostRoom(snapshot, running, now() - startedAt >= settleMs)
	};
}

/** Start the long package and unit checks alongside E2E without excluding peer recovery. */
export function claimOrder(
	shards: readonly ReleaseShard[],
	node = localCheckNode()
): ReleaseShard[] {
	// The nested game browser in slice 2 prefers the NUC. With both hosts
	// available, the first six choices each are independent of the other host.
	const preferred =
		node === 'dcnuc3'
			? ['e2e-2', 'package', 'e2e-1', 'static', 'e2e-3', 'e2e-7', 'e2e-8']
			: node === 'daniel-primary-mbp'
				? ['e2e-4', 'unit-1', 'e2e-5', 'apps', 'e2e-6', 'unit-2', 'unit-3', 'unit-4']
				: [];
	const fallback = node === 'daniel-primary-mbp' ? [8, 7, 3, 1, 2] : [6, 5, 4];
	const order = preferred.length ? [...preferred, ...fallback.map((i) => 'e2e-' + i)] : [];
	const position = ({ name }: ReleaseShard) => {
		const index = order.indexOf(name);
		return index < 0 ? order.length : index;
	};
	const rank = ({ steps }: ReleaseShard) =>
		steps.some(({ check }) => check.id === 'test:e2e')
			? 0
			: steps.some(({ check }) => check.browser)
				? 1
				: 2;
	return [...shards].sort((a, b) => position(a) - position(b) || rank(a) - rank(b));
}

// One clock per host release lets all active claims share a single guarded Git push.
function leaseRunner() {
	const leases = new Set<ClaimLease>();
	let timer: ReturnType<typeof setInterval> | undefined;
	const tick = () => {
		for (const lease of leases) void lease.renew().catch(() => undefined);
	};
	return async (lease: boolean | ClaimLease, start: () => Promise<void>, signal: AbortSignal) => {
		if (typeof lease !== 'object') return start();
		leases.add(lease);
		timer ??= setInterval(tick, lease.renewMs ?? defaultRenewMs);
		try {
			await start();
			if (!signal.aborted) await lease.finish().catch(() => undefined);
		} finally {
			leases.delete(lease);
			if (!leases.size) {
				clearInterval(timer);
				timer = undefined;
			}
		}
	};
}

function nextOpenShard(
	ordered: readonly ReleaseShard[],
	taken: ReadonlySet<string>,
	finished: ReadonlySet<string>,
	running: ReadonlyMap<string, Promise<void>>
): ReleaseShard | undefined {
	return ordered.find(({ name }) => !taken.has(name) && !finished.has(name) && !running.has(name));
}

async function tryStartNext(
	ordered: readonly ReleaseShard[],
	state: ClaimStatus,
	ctx: {
		run: ReturnType<typeof leaseRunner>;
		claims: ReleaseClaims;
		finished: Set<string>;
		running: Map<string, Promise<void>>;
		start: (shard: ReleaseShard) => Promise<void>;
		signal: AbortSignal;
	}
): Promise<void> {
	const next = nextOpenShard(ordered, state.taken, ctx.finished, ctx.running);
	const lease = next ? await ctx.claims.claim(next.name) : false;
	if (!next || !lease) return;
	const work = ctx
		.run(lease, () => ctx.start(next), ctx.signal)
		.then(() => void ctx.finished.add(next.name))
		.finally(() => ctx.running.delete(next.name));
	ctx.running.set(next.name, work);
}

/** Start parts one by one as this computer has room, until every part has finished or been claimed. */
export async function runClaimedShards(
	shards: readonly ReleaseShard[],
	claims: ReleaseClaims,
	start: (shard: ReleaseShard) => Promise<void>,
	signal: AbortSignal,
	node = localCheckNode()
): Promise<void> {
	const run = leaseRunner();
	const running = new Map<string, Promise<void>>();
	const finished = new Set<string>();
	const observe = peerProgress(shards);
	const waitMs = claims.pollMs ?? pollMs;
	const ordered = claimOrder(shards, node);
	const readState = async () =>
		claims.status ? claims.status() : { taken: await claims.taken(), done: new Set<string>() };
	while (!signal.aborted) {
		const canAdd = await claims.room(running.size);
		if (canAdd || running.size === 0) {
			const state = await patiently(readState, waitMs, signal);
			observe(state.done);
			const settled = claims.status ? state.done : state.taken;
			if (ordered.every(({ name }) => settled.has(name) || finished.has(name))) break;
			if (canAdd)
				await tryStartNext(ordered, state, { run, claims, finished, running, start, signal });
		}
		await delay(waitMs, undefined, { signal }).catch(() => undefined);
	}
	await Promise.all(running.values());
}
