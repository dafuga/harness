import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, onTestFinished, test, vi } from 'vitest';
import { trackerLandPull } from '../src/commands/projects-sessions/tracker-command/trackerLandPull';
import {
	CandidateBehindBaseError,
	runLandingCheck
} from '../src/commands/projects-sessions/tracker-command/trackerLandingCheck';
import { isBehindDefaultBranch } from '../src/commands/projects-sessions/tracker-command/trackerLandingRemoteCheck';
import { trackerLandingAuthority } from '../src/services/projects-sessions/tracker-hub-sync/trackerLandingQueue';
import { TrackerPersistenceService } from '../src/services/projects-sessions/TrackerPersistenceService';

function git(cwd: string, ...args: string[]): string {
	return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

test('runLandingCheck throws CandidateBehindBaseError on behind-base blocked receipt', async () => {
	const base1 = '1'.repeat(40);
	const base2 = '2'.repeat(40);
	const head1 = '3'.repeat(40);
	const tree1 = '5'.repeat(40);
	const blocked = JSON.stringify({
		schemaVersion: 1,
		status: 'blocked',
		base: base2,
		detail: 'The exact candidate is behind the default branch. Rebase the candidate and resubmit.'
	});
	expect(isBehindDefaultBranch(blocked)).toBe(true);
	await expect(
		runLandingCheck(
			{
				signal: new AbortController().signal,
				command: async (_bin, args) =>
					args[0] === 'show'
						? JSON.stringify({ scripts: { check: 'bun src/cli/index.ts test units' } })
						: tree1,
				tryCommand: async (bin) =>
					bin === 'git'
						? { ok: true, stdout: '', reason: '' }
						: {
								ok: false,
								stdout: blocked,
								reason: ': exit 1',
								timedOut: false,
								disconnected: false
							},
				cancel: async () => {}
			},
			{ id: 'k0wzfz', head: head1, base: base1 }
		)
	).rejects.toBeInstanceOf(CandidateBehindBaseError);
});

function behindBaseGitMock() {
	const [base1, base2, head1, head2, tree1, tree2, squash] = [
		'1',
		'2',
		'3',
		'4',
		'5',
		'6',
		'7'
	].map((c) => c.repeat(40));
	let currentHead = head1,
		currentBase = base1,
		merged = false;
	return {
		head2,
		gitMock: {
			checkout: vi.fn(async () => ({ repo: 'dafuga/harness', branch: 'feat', sha: currentHead })),
			defaultBranch: vi.fn(async () => 'main'),
			base: vi.fn(async () => currentBase),
			tree: vi.fn(async () => (currentHead === head1 ? tree1 : tree2)),
			rebase: vi.fn(async (target: string) => (currentHead = target === base2 ? head2 : head1)),
			publish: vi.fn(async () => {}),
			check: vi
				.fn()
				.mockImplementationOnce(async () => {
					currentBase = base2;
					throw new CandidateBehindBaseError();
				})
				.mockResolvedValueOnce({ mode: 'focused' as const, checkCount: 1, tree: tree2 }),
			factoryChanges: vi.fn(async () => false),
			checkFactories: vi.fn(async () => {}),
			pull: vi.fn(async () => ({
				headRefName: 'feat',
				headRefOid: currentHead,
				baseRefName: 'main' as const,
				state: merged ? ('MERGED' as const) : ('OPEN' as const),
				isCrossRepository: false as const,
				isDraft: false,
				closingIssuesReferences: [],
				mergeCommit: merged ? { oid: squash } : null
			})),
			merge: vi.fn(async () => ((merged = true), '')),
			verifyMerged: vi.fn(async () => {})
		}
	};
}

test('trackerLandPull auto-rebases and retries when exact check reports behind default branch', async () => {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	const store = new TrackerPersistenceService(db, 'hub');
	store.appendLocal({ itemId: 'k0wzfz', fields: { title: 'land', status: 'open' } });
	const port = trackerLandingAuthority(store, () => 1000);
	const { head2, gitMock } = behindBaseGitMock();
	const result = await trackerLandPull(
		{ id: 'k0wzfz', pr: 999 },
		async (req) => port(req, 'daniel-primary-mbp'),
		gitMock,
		new AbortController().signal
	);
	expect(result).toContain(`from checked head ${head2}`);
	expect(gitMock.rebase).toHaveBeenCalledTimes(2);
	expect(gitMock.check).toHaveBeenCalledTimes(2);
});
