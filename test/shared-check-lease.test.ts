import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { checkGit } from '../scripts/shared-checks/checkGit';
import { attemptLeaseRenewal } from '../scripts/shared-checks/checkLease';
import type { HeldCheckLease } from '../scripts/shared-checks/checkLease.types';
import { createTempDirectorySync } from './support/temporary';

test('attemptLeaseRenewal logs git push error and retries transient failures before expiry', () => {
	const logs: string[] = [];
	const held: HeldCheckLease = { oid: 'oid-1', expires: 180_000 };
	let calls = 0;

	const first = attemptLeaseRenewal(held, {
		write: () => {
			calls += 1;
			throw new Error('git push exited 128: fatal: unable to access remote');
		},
		read: () => 'oid-1',
		now: () => 45_000,
		log: (message) => logs.push(message)
	});
	expect(first.lostReason).toBeUndefined();
	expect(first.held).toEqual(held);
	expect(logs).toEqual([
		'shared-check lease renewal failed: git push exited 128: fatal: unable to access remote'
	]);

	const second = attemptLeaseRenewal(first.held, {
		write: () => {
			calls += 1;
			throw new Error('git push exited 128: Connection reset by peer');
		},
		read: () => {
			throw new Error('git ls-remote exited 128: Connection reset by peer');
		},
		now: () => 90_000,
		log: (message) => logs.push(message)
	});
	expect(second.lostReason).toBeUndefined();
	expect(second.held).toEqual(held);

	const third = attemptLeaseRenewal(second.held, {
		write: (prior) => {
			calls += 1;
			expect(prior).toBe('oid-1');
			return { oid: 'oid-2', expires: 315_000 };
		},
		read: () => 'oid-1',
		now: () => 135_000,
		log: (message) => logs.push(message)
	});
	expect(calls).toBe(3);
	expect(third.lostReason).toBeUndefined();
	expect(third.held).toEqual({ oid: 'oid-2', expires: 315_000 });
});

test('attemptLeaseRenewal aborts immediately when the lease was overwritten on the remote', () => {
	const logs: string[] = [];
	const held: HeldCheckLease = { oid: 'oid-1', expires: 180_000 };

	const outcome = attemptLeaseRenewal(held, {
		write: () => {
			throw new Error('git push exited 1: ! [rejected] stale info');
		},
		read: () => 'oid-other-worker',
		now: () => 45_000,
		log: (message) => logs.push(message)
	});

	expect(outcome.lostReason).toContain('The shared check lease was lost:');
	expect(outcome.lostReason).toContain('stale info');
	expect(logs).toHaveLength(1);
});

test('attemptLeaseRenewal aborts when renewal still fails at or after lease expiry', () => {
	const logs: string[] = [];
	const held: HeldCheckLease = { oid: 'oid-1', expires: 180_000 };

	const outcome = attemptLeaseRenewal(held, {
		write: () => {
			throw new Error('git push exited 128: timeout');
		},
		read: () => 'oid-1',
		now: () => 180_000,
		log: (message) => logs.push(message)
	});

	expect(outcome.lostReason).toContain(
		'The shared check lease expired before it could be renewed:'
	);
	expect(outcome.lostReason).toContain('timeout');
	expect(logs).toHaveLength(1);
});

test('checkGit reports sanitized exit status when git push fails', () => {
	const folder = createTempDirectorySync('harness-check-git-err-');
	try {
		const repo = join(folder, 'repo');
		mkdirSync(repo);
		execFileSync('git', ['-C', repo, 'init', '-q']);
		expect(() =>
			checkGit(repo, ['push', join(folder, 'missing-remote'), 'HEAD:refs/test'])
		).toThrow(/^git push exited \d+\.$/);
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
});
