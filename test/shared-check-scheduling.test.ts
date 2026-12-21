import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, onTestFinished, test, vi } from 'vitest';
import { rebaseCurrentBranch } from '../scripts/shared-checks/checkGit';
import {
	allowsE2e,
	backgroundArguments,
	isDedicatedRunner
} from '../scripts/shared-checks/checkScheduling';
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

function withFakeHome(node: string, run: () => void, allowLocal?: string) {
	const home = mkdtempSync(join(tmpdir(), 'harness-check-sched-'));
	mkdirSync(join(home, '.config', 'harness'), { recursive: true });
	writeFileSync(join(home, '.config', 'harness', 'tracker.json'), JSON.stringify({ node }));
	const prevHome = process.env.HOME;
	const prevAllow = process.env.HARNESS_CHECK_ALLOW_LOCAL_E2E;
	const prevCi = process.env.GITHUB_ACTIONS;
	process.env.HOME = home;
	delete process.env.GITHUB_ACTIONS;
	if (allowLocal === undefined) delete process.env.HARNESS_CHECK_ALLOW_LOCAL_E2E;
	else process.env.HARNESS_CHECK_ALLOW_LOCAL_E2E = allowLocal;
	try {
		run();
	} finally {
		process.env.HOME = prevHome;
		if (prevAllow === undefined) delete process.env.HARNESS_CHECK_ALLOW_LOCAL_E2E;
		else process.env.HARNESS_CHECK_ALLOW_LOCAL_E2E = prevAllow;
		if (prevCi !== undefined) process.env.GITHUB_ACTIONS = prevCi;
		rmSync(home, { recursive: true, force: true });
	}
}

test('daniel-primary-mbp allows local E2E while keeping interactive background QoS', () => {
	if (process.platform !== 'darwin') return;
	withFakeHome('daniel-primary-mbp', () => {
		expect(allowsE2e()).toBe(true);
		expect(isDedicatedRunner()).toBe(false);
		expect(backgroundArguments(['bun', 'test'])).toContain('/usr/sbin/taskpolicy');
		expect(backgroundArguments(['bun', 'test'], true)).not.toContain('/usr/sbin/taskpolicy');
	});
	withFakeHome(
		'daniel-primary-mbp',
		() => {
			expect(allowsE2e()).toBe(false);
		},
		'0'
	);
	withFakeHome('harbor-mbp-2', () => {
		expect(allowsE2e()).toBe(true);
		expect(isDedicatedRunner()).toBe(true);
		expect(backgroundArguments(['bun', 'test'])).not.toContain('/usr/sbin/taskpolicy');
	});
});

test('rebaseCurrentBranch rebases a clean local branch behind base and aborts on conflict', () => {
	const dir = mkdtempSync(join(tmpdir(), 'harness-check-rebase-'));
	try {
		git(dir, 'init', '-q', '-b', 'main');
		git(dir, 'config', 'user.name', 'Test');
		git(dir, 'config', 'user.email', 'test@example.invalid');
		writeFileSync(join(dir, 'a.txt'), 'one\n');
		git(dir, 'add', '.');
		git(dir, 'commit', '-qm', 'base');
		git(dir, 'switch', '-q', '-c', 'feature');
		writeFileSync(join(dir, 'b.txt'), 'feature\n');
		git(dir, 'add', '.');
		git(dir, 'commit', '-qm', 'feature');
		git(dir, 'switch', '-q', 'main');
		writeFileSync(join(dir, 'c.txt'), 'main-advance\n');
		git(dir, 'add', '.');
		git(dir, 'commit', '-qm', 'advance');
		const base = git(dir, 'rev-parse', 'main');
		git(dir, 'switch', '-q', 'feature');
		expect(rebaseCurrentBranch(dir, base)).toBe('feature');
		expect(git(dir, 'merge-base', base, 'HEAD')).toBe(base);
		git(dir, 'switch', '-q', '--detach', 'HEAD');
		expect(rebaseCurrentBranch(dir, base)).toBeUndefined();
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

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
