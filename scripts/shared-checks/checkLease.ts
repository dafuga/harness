// @harness-uid u_sbz3zzk4fx
import { ExpectedCliError } from '../../src/core/errors';
import { clearInterval, setInterval } from 'node:timers';
import { expiredNucMessage } from './checkScheduling';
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
			held = writeLease(target, held);
			leaseExpiresAt = Date.now() + leaseMs;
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
				return writeLease(target, prior);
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

function leaseSuperseded(target: CheckLeaseTarget, held: string): boolean {
	try {
		return readLease(target) !== held;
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

function pushLease({ repo, remote, ref }: CheckLeaseTarget, prior: string | undefined, oid = '') {
	const lease = `--force-with-lease=${ref}:${prior ?? ''}`;
	checkGit(repo, [...pushOptions, lease, remote, `${oid}:${ref}`]);
}

const pushOptions = ['push', '--quiet', '--no-verify', '--no-follow-tags'];
const nucPrefix = 'refs/harness/nuc/v1/';
const offerRef = nucPrefix + 'offer';

function message(value: unknown) {
	return JSON.stringify(value) + '\n';
}

function readNucRefs(repo: string, refs: string[]) {
	const lines = checkGit(repo, ['ls-remote', '--refs', 'origin', ...refs]).split('\n');
	return refs.map((ref) => lines.find((line) => line.endsWith('\t' + ref))?.split('\t')[0]);
}

function fetchRef(repo: string, ref: string) {
	checkGit(repo, ['fetch', '--no-tags', '--no-auto-gc', '--no-write-fetch-head', 'origin', ref]);
}
function validClaim(repo: string, ref: string, offer: string, claim: string) {
	fetchRef(repo, ref);
	const { worker } = JSON.parse(checkGit(repo, ['show', '-s', '--format=%B', claim]));
	return (
		typeof worker === 'string' &&
		/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(worker) &&
		claim === emptyCheckCommit(repo, message({ offer, worker }), false)
	);
}

// Delete only this challenge's observed refs. A concurrent replacement must survive.
function revokeOffer(repo: string, refs: string[], offer: string) {
	const current = readNucRefs(repo, refs);
	const remove = refs.filter((ref, i) => current[i] && (ref !== offerRef || current[i] === offer));
	if (remove.length) {
		const leases = remove.map(
			(ref) => '--force-with-lease=' + ref + ':' + current[refs.indexOf(ref)]
		);
		const deletes = remove.map((ref) => ':' + ref);
		checkGit(repo, [...pushOptions, '--atomic', ...leases, 'origin', ...deletes]);
	}
	return current;
}

function expiredOffer(repo: string) {
	const [prior] = readNucRefs(repo, [offerRef]);
	if (!prior) return undefined;
	fetchRef(repo, offerRef);
	const canonical = expiredNucMessage(checkGit(repo, ['show', '-s', '--format=%B', prior]));
	if (!canonical || emptyCheckCommit(repo, canonical, false) !== prior)
		throw new ExpectedCliError('Another shared check offer is active.');
	return prior;
}

export async function publishNucOffer(
	repo: string,
	job: { nonce: string; expires: number },
	receipt: string,
	enabled: () => boolean
) {
	const refs = [offerRef, nucPrefix + 'claims/' + job.nonce, nucPrefix + 'results/' + job.nonce];
	const offer = emptyCheckCommit(repo, message(job), true);
	const target = { repo, remote: 'origin', ref: offerRef, owner: job.nonce };
	const prior = expiredOffer(repo);
	if (!enabled()) return false;
	pushLease(target, prior, offer);
	let proof, final;
	try {
		proof = await awaitResult(repo, refs, { offer, receipt }, enabled);
	} finally {
		final = revokeOffer(repo, refs, offer);
	}
	return !!proof && enabled() && final.every((oid, i) => oid === proof[i]);
}

async function awaitResult(
	repo: string,
	refs: string[],
	{ offer, receipt }: { offer: string; receipt: string },
	enabled: () => boolean
) {
	let claim: string | undefined;
	const deadline = Date.now() + 45_000;
	while (enabled()) {
		const current = readNucRefs(repo, refs);
		const [active, worker, output] = current;
		if (active !== offer) return undefined;
		if (!claim) {
			if (Date.now() >= deadline) return undefined;
			if (worker && !validClaim(repo, refs[1], offer, worker)) return undefined;
			claim = worker;
		} else if (claim !== worker) return undefined;
		if (output) return verified(current, receipt, repo);
		await Bun.sleep(1000);
	}
	return undefined;
}

function verified(current: (string | undefined)[], receipt: string, repo: string) {
	const [offer, claim, output] = current;
	return claim && output === emptyCheckCommit(repo, message({ offer, claim, receipt }), false)
		? current
		: undefined;
}
