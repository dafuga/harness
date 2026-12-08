// @harness-uid u_sbz3zzk4fx
import { ExpectedCliError } from '../../src/core/errors';
import { randomUUID } from 'node:crypto';
import { checkGit, emptyCheckCommit } from './checkGit';
import type { CandidateTree, CheckLeaseTarget } from './sharedCheck.types';

const leaseMs = 180_000;
const renewalMs = 45_000;
const retryBaseMs = 5_000;
const retryFloorMs = 1_000;

export interface HeldCheckLease {
	oid: string;
	expires: number;
}

export interface LeaseRenewalLog {
	event: 'shared-check-lease-renewal-failed';
	attempt: number;
	msUntilExpiry: number;
	nextRetryMs?: number;
	outcome: 'retrying' | 'lost' | 'expired';
	error: string;
}

export interface LeaseRenewalHooks {
	write: (prior: string) => HeldCheckLease;
	read: () => string | undefined;
	now?: () => number;
	log?: (entry: LeaseRenewalLog) => void;
}

export interface LeaseRenewalOutcome {
	held: HeldCheckLease;
	failures: number;
	retryInMs: number;
	lostReason?: string;
}

export async function withSharedCheckLease<T>(
	candidate: CandidateTree,
	remote: string | undefined,
	signal: AbortSignal,
	check: (signal: AbortSignal) => Promise<T>
): Promise<T> {
	if (!remote) return await check(signal);
	const { repo, tree } = candidate;
	const ref = `refs/harness/check-inflight/v1/${tree}`;
	const lost = new AbortController();
	const target = { repo, remote, ref, owner: randomUUID() };
	let held = await claimCheckLease(target, signal);
	let failures = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const hooks: LeaseRenewalHooks = {
		write: (prior) => writeLease(target, prior),
		read: () => readLease(target),
		log: (entry) => console.error(JSON.stringify({ ...entry, ref, owner: target.owner }))
	};
	const schedule = (delay: number) => {
		timer = setTimeout(() => {
			const outcome = attemptLeaseRenewal(held, hooks, failures);
			held = outcome.held;
			failures = outcome.failures;
			if (outcome.lostReason) lost.abort(new ExpectedCliError(outcome.lostReason));
			else schedule(outcome.retryInMs);
		}, delay);
	};
	schedule(renewalMs);
	try {
		const result = await check(AbortSignal.any([signal, lost.signal]));
		lost.signal.throwIfAborted();
		return result;
	} finally {
		clearTimeout(timer);
		try {
			pushLease(target, held.oid);
		} catch {
			// The exact ownership check prevents deleting another worker's lease.
		}
	}
}

/**
 * Delay before the next renewal try: 5 s doubling to the 45 s cadence, never past expiry.
 * Once the lease has expired no retry is scheduled, so the floor only keeps the value sane.
 */
export function leaseRetryDelayMs(failures: number, msUntilExpiry: number): number {
	if (failures === 0) return renewalMs;
	const backoff = Math.min(renewalMs, retryBaseMs * 2 ** (failures - 1));
	if (msUntilExpiry <= 0) return retryFloorMs;
	return Math.min(backoff, msUntilExpiry);
}

export function attemptLeaseRenewal(
	held: HeldCheckLease,
	hooks: LeaseRenewalHooks,
	failures = 0
): LeaseRenewalOutcome {
	try {
		return { held: hooks.write(held.oid), failures: 0, retryInMs: renewalMs };
	} catch (error) {
		const attempt = failures + 1;
		const detail = formatLeaseError(error);
		const msUntilExpiry = held.expires - (hooks.now ?? Date.now)();
		const lostReason = lostLeaseReason(held, hooks, detail, msUntilExpiry);
		const retryInMs = leaseRetryDelayMs(attempt, msUntilExpiry);
		const outcome = lostReason ? (isExpired(msUntilExpiry) ? 'expired' : 'lost') : 'retrying';
		const nextRetryMs = lostReason ? undefined : retryInMs;
		const entry = { event: 'shared-check-lease-renewal-failed' as const, attempt, error: detail };
		(hooks.log ?? console.error)({ ...entry, msUntilExpiry, nextRetryMs, outcome });
		return { held, failures: attempt, retryInMs, lostReason };
	}
}

function isExpired(msUntilExpiry: number): boolean {
	return msUntilExpiry <= 0;
}

function lostLeaseReason(
	held: HeldCheckLease,
	hooks: LeaseRenewalHooks,
	detail: string,
	msUntilExpiry: number
): string | undefined {
	if (isLeaseLost(held.oid, hooks.read)) return `The shared check lease was lost: ${detail}`;
	if (isExpired(msUntilExpiry))
		return `The shared check lease expired before it could be renewed: ${detail}`;
	return undefined;
}

function isLeaseLost(oid: string, read: () => string | undefined): boolean {
	try {
		return read() !== oid;
	} catch {
		return false;
	}
}

function formatLeaseError(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

async function claimCheckLease(
	target: CheckLeaseTarget,
	signal: AbortSignal
): Promise<HeldCheckLease> {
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

function writeLease(target: CheckLeaseTarget, prior: string | undefined): HeldCheckLease {
	const expires = Date.now() + leaseMs;
	const oid = emptyCheckCommit(
		target.repo,
		`Harness check lease v1\n${expires}\n${target.owner}\n`,
		true
	);
	pushLease(target, prior, oid);
	return { oid, expires };
}

function pushLease({ repo, remote, ref }: CheckLeaseTarget, prior: string | undefined, oid = '') {
	checkGit(repo, [
		'push',
		'--quiet',
		'--no-verify',
		`--force-with-lease=${ref}:${prior ?? ''}`,
		remote,
		`${oid}:${ref}`
	]);
}
