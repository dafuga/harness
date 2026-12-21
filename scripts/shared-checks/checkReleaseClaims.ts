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
	readClaimEntries
} from './checkClaimRefs';
import type {
	ClaimLease,
	ClaimOptions,
	ClaimStatus,
	ReleaseClaims,
	ReleaseShard
} from './checkRelease.types';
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
			return makeClaimLease(repo, ref, oid, { node, owner, leaseMs, renewMs, now, parsed });
		},
		room: (running) => hasHostRoom(snapshot, running, now() - startedAt >= settleMs)
	};
}

/**
 * The order to claim in. Not every computer may run browser parts, so one that may takes those
 * first and leaves the rest to the others. The end-to-end slices are the longest of them.
 */
export function claimOrder(
	shards: readonly ReleaseShard[],
	node = localCheckNode()
): ReleaseShard[] {
	// Prefer the NUC for the nested game browser in slice 2. Start at opposite
	// ends of the measured split without excluding any work after a lost peer.
	const preferred =
		node === 'dcnuc3'
			? [2, 1, 3, 7, 8, 6, 5, 4]
			: node === 'daniel-primary-mbp'
				? [4, 5, 6, 8, 7, 3, 1, 2]
				: [];
	const order = preferred.map((index) => 'e2e-' + index);
	const rank = ({ steps }: ReleaseShard) =>
		steps.some(({ check }) => check.id === 'test:e2e')
			? 0
			: steps.some(({ check }) => check.browser)
				? 1
				: 2;
	return [...shards].sort(
		(a, b) => rank(a) - rank(b) || order.indexOf(a.name) - order.indexOf(b.name)
	);
}

async function runWithLease(
	lease: boolean | ClaimLease,
	start: () => Promise<void>,
	signal: AbortSignal
): Promise<void> {
	const timer =
		typeof lease === 'object'
			? setInterval(
					() => void lease.renew().catch(() => undefined),
					lease.renewMs ?? defaultRenewMs
				)
			: undefined;
	try {
		await start();
		if (typeof lease === 'object' && !signal.aborted) await lease.finish().catch(() => undefined);
	} finally {
		if (timer) clearInterval(timer);
	}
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
	const work = runWithLease(lease, () => ctx.start(next), ctx.signal)
		.then(() => void ctx.finished.add(next.name))
		.finally(() => ctx.running.delete(next.name));
	ctx.running.set(next.name, work);
}

/** Start parts one by one as this computer has room, until every part has finished or been claimed. */
export async function runClaimedShards(
	shards: readonly ReleaseShard[],
	claims: ReleaseClaims,
	start: (shard: ReleaseShard) => Promise<void>,
	signal: AbortSignal
): Promise<void> {
	const running = new Map<string, Promise<void>>();
	const finished = new Set<string>();
	const waitMs = claims.pollMs ?? pollMs;
	const ordered = claimOrder(shards);
	const readState = async () =>
		claims.status ? claims.status() : { taken: await claims.taken(), done: new Set<string>() };
	while (!signal.aborted) {
		const canAdd = await claims.room(running.size);
		if (canAdd || running.size === 0) {
			const state = await patiently(readState, waitMs, signal);
			const settled = claims.status ? state.done : state.taken;
			if (ordered.every(({ name }) => settled.has(name) || finished.has(name))) break;
			if (canAdd) await tryStartNext(ordered, state, { claims, finished, running, start, signal });
		}
		await delay(waitMs, undefined, { signal }).catch(() => undefined);
	}
	await Promise.all(running.values());
}
