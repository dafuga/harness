import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { ResourceSnapshot } from '../../src/core/execution-runtimes/resourceTypes';
import { checkGit, emptyCheckCommit } from './checkGit';
import type { ReleaseShard } from './checkReleasePlan';
import { localCheckNode } from './checkScheduling';
import type { CandidateTree } from './sharedCheck.types';

const prefix = 'refs/harness/release-part/v1/';
const pollMs = 3_000;
/** A new part needs this long before its work shows in the measured load. */
const settleMs = 15_000;

export interface ReleaseClaims {
	/** Names of parts that some computer already runs. */
	taken: () => Set<string>;
	/** Win one part. Only one computer can create its ref. */
	claim: (part: string) => boolean;
	/** Whether this computer can start one more part next to the ones it runs. */
	room: (running: number) => Promise<boolean>;
	pollMs?: number;
}

export function releaseClaims(
	{ repo, share }: CandidateTree,
	snapshot: () => Promise<ResourceSnapshot>
): ReleaseClaims {
	if (!share || !/^[0-9a-f-]{36}$/.test(share)) throw new Error('Invalid shared release ID.');
	const refs = prefix + share + '/';
	let startedAt = 0;
	return {
		taken: () => {
			const listed = checkGit(repo, ['ls-remote', '--refs', 'origin', refs + '*']);
			const names = listed.split('\n').map((line) => line.split('\t')[1]);
			return new Set(names.flatMap((ref) => (ref ? [ref.slice(refs.length)] : [])));
		},
		claim: (part) => {
			const message = `Harness release part\n${localCheckNode()} ${randomUUID()}\n`;
			const oid = emptyCheckCommit(repo, message, true);
			const ref = refs + part;
			try {
				const create = [`--force-with-lease=${ref}:`, 'origin', `${oid}:${ref}`];
				checkGit(repo, ['push', '--quiet', '--no-verify', ...create]);
			} catch {
				// Another computer won it, or the push reached origin and only its answer was lost.
				const held = checkGit(repo, ['ls-remote', '--refs', 'origin', ref]).split('\t')[0];
				if (held !== oid) return false;
			}
			startedAt = Date.now();
			return true;
		},
		room: async (running) => {
			if (Date.now() - startedAt < settleMs) return false;
			const sample = await snapshot();
			if (sample.status !== 'available' || sample.memoryPressure === 'critical') return false;
			// Always keep one part going, so a busy computer is slow rather than stuck.
			if (running === 0) return true;
			const spare = sample.cpuAvailableCores - sample.usableCores * 0.1;
			return spare >= 1.5 && running < sample.usableCores * 0.75;
		}
	};
}

/** Remove the claims once every computer has reported. */
export function clearReleaseClaims(repo: string, share: string): void {
	const listed = checkGit(repo, ['ls-remote', '--refs', 'origin', `${prefix}${share}/*`]);
	const refs = listed.split('\n').flatMap((line) => line.split('\t')[1] ?? []);
	if (refs.length)
		checkGit(repo, ['push', '--quiet', '--no-verify', 'origin', ...refs.map((ref) => ':' + ref)]);
}

/** Start parts one by one as this computer has room, until every part has been claimed. */
export async function runClaimedShards(
	shards: readonly ReleaseShard[],
	claims: ReleaseClaims,
	start: (shard: ReleaseShard) => Promise<void>,
	signal: AbortSignal
): Promise<void> {
	const running = new Set<Promise<void>>();
	let open = [...shards];
	while (open.length && !signal.aborted) {
		if (await claims.room(running.size)) {
			const taken = claims.taken();
			open = open.filter(({ name }) => !taken.has(name));
			const next = open.shift();
			if (next && claims.claim(next.name)) {
				const work: Promise<void> = start(next).finally(() => running.delete(work));
				running.add(work);
			}
		}
		if (open.length)
			await delay(claims.pollMs ?? pollMs, undefined, { signal }).catch(() => undefined);
	}
	await Promise.all(running);
}
