// @harness-uid u_sbz3zzk4fx
import { ExpectedCliError } from '../../src/core/errors';
import { clearInterval, setInterval } from 'node:timers';
import { randomUUID } from 'node:crypto';
import { checkGit, emptyCheckCommit } from './checkGit';
import type { CandidateTree, CheckLeaseTarget } from './sharedCheck.types';

const leaseMs = 300_000;
const renewalMs = 60_000;

export async function withSharedCheckLease<T>(
	candidate: CandidateTree,
	remote: string | undefined,
	signal: AbortSignal,
	...operation: [
		check: (signal: AbortSignal, owner?: string) => Promise<T>,
		requireOwnership?: boolean
	]
): Promise<T> {
	const [check, requireOwnership = false] = operation;
	if (!remote && requireOwnership) throw new ExpectedCliError('A peer needs a shared check lease.');
	if (!remote) return await check(signal);
	const { repo, tree, parts } = candidate;
	// Two computers may each run their own part of the same release.
	const ref = `refs/harness/check-inflight/v1/${tree}${parts ? `-${parts.join('-')}` : ''}`;
	const lost = new AbortController();
	const target = { repo, remote, ref, owner: randomUUID() };
	let held = await claimCheckLease(target, signal);
	let leaseExpiresAt = Date.now() + leaseMs;
	const timer = setInterval(() => {
		try {
			held = pushOwnLease(target, held);
			leaseExpiresAt = leaseExpiry(repo, held);
		} catch {
			if (Date.now() + renewalMs >= leaseExpiresAt || leaseSuperseded(target, held))
				lost.abort(new ExpectedCliError('The shared check lease could not be renewed.'));
		}
	}, renewalMs);
	try {
		const result = await check(AbortSignal.any([signal, lost.signal]), target.owner);
		lost.signal.throwIfAborted();
		if (requireOwnership) {
			signal.throwIfAborted();
			if (readLease(target) !== held || Date.now() >= leaseExpiresAt)
				throw new ExpectedCliError('The peer no longer owns the shared check lease.');
		}
		return result;
	} finally {
		clearInterval(timer);
		try {
			pushLease(target, held);
		} catch {
			// The exact ownership check prevents deleting another worker's lease.
		}
	}
}

async function claimCheckLease(target: CheckLeaseTarget, signal: AbortSignal): Promise<string> {
	while (true) {
		signal.throwIfAborted();
		const prior = readLease(target);
		if (!prior || expiry(target, prior) < Date.now()) {
			try {
				return pushOwnLease(target, prior);
			} catch {
				if (readLease(target) === prior)
					throw new ExpectedCliError('The shared Git remote did not accept the check lease.');
			}
		}
		await Bun.sleep(2_000);
	}
}

function readLease({ repo, remote, ref }: CheckLeaseTarget): string | undefined {
	const listed = checkGit(repo, ['ls-remote', '--refs', remote, ref]);
	return listed ? listed.split('\t')[0] : undefined;
}

export function leaseSuperseded(target: CheckLeaseTarget, held: string): boolean {
	try {
		const current = readLease(target);
		return current !== held && !ownsLease(target, current);
	} catch {
		return false;
	}
}

function expiry({ repo, remote, ref }: CheckLeaseTarget, oid: string): number {
	try {
		return leaseExpiry(repo, oid);
	} catch {
		checkGit(repo, ['fetch', '--no-tags', '--no-auto-gc', '--no-write-fetch-head', remote, ref]);
		return leaseExpiry(repo, oid);
	}
}

function leaseExpiry(repo: string, oid: string): number {
	const message = checkGit(repo, ['show', '-s', '--format=%B', oid]);
	const match = /^Harness check lease v1\n(\d+)\n[0-9a-f-]+$/.exec(message);
	const expires = Number(match?.[1]);
	if (!Number.isSafeInteger(expires))
		throw new ExpectedCliError('The shared check lease is invalid.');
	return expires;
}

/** Claim or renew. A push can land while its answer is lost, so check whose lease is there. */
export function pushOwnLease(target: CheckLeaseTarget, prior: string | undefined): string {
	try {
		return writeLease(target, prior);
	} catch (error) {
		const current = readLease(target);
		if (current && current !== prior && ownsLease(target, current)) return current;
		throw error;
	}
}

/** Our own leases are always in the local repository. Another computer's cannot name our owner. */
function ownsLease({ repo, owner }: CheckLeaseTarget, oid: string | undefined): boolean {
	if (!oid) return false;
	try {
		return checkGit(repo, ['show', '-s', '--format=%B', oid]).endsWith(`\n${owner}`);
	} catch {
		return false;
	}
}

function writeLease(target: CheckLeaseTarget, prior: string | undefined): string {
	const expires = Date.now() + leaseMs;
	const oid = emptyCheckCommit(
		target.repo,
		`Harness check lease v1\n${expires}\n${target.owner}\n`,
		true
	);
	pushLease(target, prior, oid);
	return oid;
}

export function pushLease(
	{ repo, remote, ref }: CheckLeaseTarget,
	prior: string | undefined,
	oid = ''
) {
	const lease = `--force-with-lease=${ref}:${prior ?? ''}`;
	checkGit(repo, [...pushOptions, lease, remote, `${oid}:${ref}`]);
}

export const pushOptions = ['push', '--quiet', '--no-verify', '--no-follow-tags'];
