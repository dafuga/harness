import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { checkGit } from '../scripts/shared-checks/checkGit';
import {
	attemptLeaseRenewal,
	leaseRetryDelayMs,
	type HeldCheckLease,
	type LeaseRenewalLog
} from '../scripts/shared-checks/checkLease';

const held: HeldCheckLease = { oid: 'oid-1', expires: 180_000 };

const failWith = (message: string) => () => {
	throw new Error(message);
};

test('attemptLeaseRenewal retries a failed renewal with growing delays and structured logs', () => {
	const logs: LeaseRenewalLog[] = [];
	const log = (entry: LeaseRenewalLog) => logs.push(entry);
	const write = failWith('git push exited 128: Connection reset by peer');
	const read = failWith('git ls-remote exited 128: Connection reset by peer');

	const first = attemptLeaseRenewal(held, { write, read: () => 'oid-1', now: () => 45_000, log });
	expect(first).toMatchObject({ held, failures: 1, retryInMs: 5_000 });
	const second = attemptLeaseRenewal(
		first.held,
		{ write, read, now: () => 50_000, log },
		first.failures
	);
	expect(second).toMatchObject({ held, failures: 2, retryInMs: 10_000 });
	expect(first.lostReason ?? second.lostReason).toBeUndefined();
	expect(logs).toEqual([
		{
			event: 'shared-check-lease-renewal-failed',
			attempt: 1,
			error: 'git push exited 128: Connection reset by peer',
			msUntilExpiry: 135_000,
			nextRetryMs: 5_000,
			outcome: 'retrying'
		},
		{
			event: 'shared-check-lease-renewal-failed',
			attempt: 2,
			error: 'git push exited 128: Connection reset by peer',
			msUntilExpiry: 130_000,
			nextRetryMs: 10_000,
			outcome: 'retrying'
		}
	]);
});

test('attemptLeaseRenewal resets the failure count and cadence after a successful renewal', () => {
	const logs: LeaseRenewalLog[] = [];
	const outcome = attemptLeaseRenewal(
		held,
		{
			write: (prior) => {
				expect(prior).toBe('oid-1');
				return { oid: 'oid-2', expires: 240_000 };
			},
			read: () => 'oid-1',
			now: () => 60_000,
			log: (entry) => logs.push(entry)
		},
		2
	);
	expect(outcome).toEqual({
		held: { oid: 'oid-2', expires: 240_000 },
		failures: 0,
		retryInMs: 45_000
	});
	expect(logs).toHaveLength(0);
});

test('attemptLeaseRenewal aborts immediately when the lease was overwritten on the remote', () => {
	const logs: LeaseRenewalLog[] = [];

	const outcome = attemptLeaseRenewal(held, {
		write: () => {
			throw new Error('git push exited 1: ! [rejected] stale info');
		},
		read: () => 'oid-other-worker',
		now: () => 45_000,
		log: (entry) => logs.push(entry)
	});

	expect(outcome.lostReason).toContain('The shared check lease was lost:');
	expect(outcome.lostReason).toContain('stale info');
	expect(logs).toHaveLength(1);
	expect(logs[0]).toMatchObject({ outcome: 'lost', attempt: 1 });
	expect(logs[0]?.nextRetryMs).toBeUndefined();
});

test('attemptLeaseRenewal aborts when renewal still fails at or after lease expiry', () => {
	const logs: LeaseRenewalLog[] = [];

	const outcome = attemptLeaseRenewal(
		held,
		{
			write: () => {
				throw new Error('git push exited 128: timeout');
			},
			read: () => 'oid-1',
			now: () => 180_000,
			log: (entry) => logs.push(entry)
		},
		4
	);

	expect(outcome.lostReason).toContain(
		'The shared check lease expired before it could be renewed:'
	);
	expect(outcome.lostReason).toContain('timeout');
	expect(logs).toHaveLength(1);
	expect(logs[0]).toMatchObject({ outcome: 'expired', attempt: 5, msUntilExpiry: 0 });
});

test('leaseRetryDelayMs backs off from 5 s to the 45 s cadence and never overshoots expiry', () => {
	expect([0, 1, 2, 3, 4, 5, 9].map((n) => leaseRetryDelayMs(n, 600_000))).toEqual([
		45_000, 5_000, 10_000, 20_000, 40_000, 45_000, 45_000
	]);
	expect(leaseRetryDelayMs(3, 12_000)).toBe(12_000);
	expect(leaseRetryDelayMs(3, 400)).toBe(400);
	expect(leaseRetryDelayMs(3, 1)).toBe(1);
	expect(leaseRetryDelayMs(3, -5)).toBe(1_000);
});

test('checkGit includes stderr detail when git push fails', () => {
	const folder = mkdtempSync(join(tmpdir(), 'harness-check-git-err-'));
	try {
		const repo = join(folder, 'repo');
		mkdirSync(repo);
		execFileSync('git', ['-C', repo, 'init', '-q']);
		expect(() =>
			checkGit(repo, ['push', join(folder, 'missing-remote'), 'HEAD:refs/test'])
		).toThrow(/git push exited \d+: .+/);
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
});
