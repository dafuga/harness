import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { leaseSuperseded, pushOwnLease } from '../scripts/shared-checks/checkLease';
import { withTempDir } from './support/temporary';

const ref = 'refs/harness/check-inflight/v1/tree';

async function withRemote(
	run: (hosts: {
		mine: Parameters<typeof pushOwnLease>[0];
		other: Parameters<typeof pushOwnLease>[0];
		loseAnswers: (lose: boolean) => void;
	}) => void
) {
	await withTempDir('lease-renewal-', (root) => {
		const remote = join(root, 'remote.git');
		execFileSync('git', ['init', '-q', '--bare', remote]);
		const [mine, other] = ['mine', 'other'].map((owner) => {
			const repo = join(root, owner);
			execFileSync('git', ['init', '-q', repo]);
			return { repo, remote, ref, owner };
		});
		run({
			mine: mine,
			other: other,
			// The hook runs after the ref changed, so the push lands but its sender sees a failure.
			loseAnswers: (lose) =>
				writeFileSync(
					join(remote, 'hooks/post-receive'),
					`#!/bin/sh\n${lose ? 'kill -9 $PPID' : 'exit 0'}\n`,
					{ mode: 0o755 }
				)
		});
		return Promise.resolve();
	});
}

test('a renewal that landed without an answer is still our lease', async () => {
	await withRemote(({ mine, loseAnswers }) => {
		const first = pushOwnLease(mine, undefined);
		loseAnswers(true);
		const second = pushOwnLease(mine, first);
		expect(second).not.toBe(first);
		// Even when only an older commit is known locally, our own renewal is not another owner.
		expect(leaseSuperseded(mine, first)).toBe(false);
		loseAnswers(false);
		expect(pushOwnLease(mine, second)).not.toBe(second);
	});
}, 60_000);

test('a first claim that landed without an answer is ours', async () => {
	await withRemote(({ mine, loseAnswers }) => {
		loseAnswers(true);
		expect(leaseSuperseded(mine, pushOwnLease(mine, undefined))).toBe(false);
	});
}, 60_000);

test('a lease that another computer took is lost', async () => {
	await withRemote(({ mine, other }) => {
		const held = pushOwnLease(mine, undefined);
		pushOwnLease(other, held);
		expect(() => pushOwnLease(mine, held)).toThrow('git push exited');
		expect(leaseSuperseded(mine, held)).toBe(true);
	});
}, 60_000);
