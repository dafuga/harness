import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { resolveMainRef as resolveMainRefFromGit } from '../../src/lib/explorer/explorerGit';
import {
	readSnapshotHead,
	resolveMainRef as resolveMainRefFromSnapshot
} from '../../src/lib/explorer/explorerGitSnapshotFs';
import { readBuiltStatus } from '../../src/lib/explorer/readPartBuilt';
import { readPartHistory } from '../../src/lib/explorer/readPartHistory';
import {
	cleanTempDirs,
	initHistoryRepo,
	makeDemoSnapshot
} from './explore-history-commit-built.fixture';

afterEach(cleanTempDirs);

function git(cwd: string, args: string[]): string {
	return execFileSync('git', args, {
		cwd,
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'ignore']
	}).trim();
}

function commitPage(root: string, pagePath: string, content: string, message: string): string {
	writeFileSync(join(root, pagePath), content);
	git(root, ['add', pagePath]);
	git(root, [
		'-c',
		'user.name=Test Author',
		'-c',
		'user.email=test@example.invalid',
		'commit',
		'-m',
		message
	]);
	return git(root, ['rev-parse', 'HEAD']);
}

test('resolveMainRef prefers origin/main when local main is stale behind it', () => {
	const repo = initHistoryRepo();
	// Point origin/main to current main (repo.mainSha), then rewind local main to baseSha.
	git(repo.root, ['update-ref', 'refs/remotes/origin/main', repo.mainSha]);
	git(repo.root, ['update-ref', 'refs/heads/main', repo.baseSha]);
	git(repo.root, ['checkout', '--detach', repo.mainSha]);

	expect(resolveMainRefFromGit(repo.root)).toBe('refs/remotes/origin/main');
	expect(resolveMainRefFromSnapshot(repo.root)).toBe('refs/remotes/origin/main');
	expect(readSnapshotHead(repo.root, 'refs/remotes/origin/main')).toEqual({
		commit: repo.mainSha,
		branch: 'main'
	});

	const snapshot = makeDemoSnapshot(repo.pagePath, repo.compPath);
	const history = readPartHistory({ root: repo.root, snapshot, part: 'DemoPage' });
	expect(history.ok).toBe(true);
	if (history.ok) {
		expect(history.data.state).toBe('latest');
		expect(history.data.branch).toBe('main');
		expect(history.data.commits[0]).toMatchObject({
			sha: repo.mainSha,
			isMain: true,
			branch: 'main'
		});
	}

	const built = readBuiltStatus({ project: 'harness', root: repo.root, snapshot });
	expect(built.ok && built.data.branch).toBe('main');
});

test('resolveMainRef keeps local main when local main is ahead of or equal to origin/main', () => {
	const repo = initHistoryRepo();
	git(repo.root, ['update-ref', 'refs/remotes/origin/main', repo.baseSha]);
	expect(resolveMainRefFromSnapshot(repo.root)).toBe('refs/heads/main');

	git(repo.root, ['update-ref', 'refs/remotes/origin/main', repo.mainSha]);
	expect(resolveMainRefFromSnapshot(repo.root)).toBe('refs/heads/main');
});

test('resolveMainRef prefers origin/main when local main and origin/main diverge', () => {
	const repo = initHistoryRepo();
	git(repo.root, ['update-ref', 'refs/remotes/origin/main', repo.mainSha]);
	git(repo.root, ['checkout', '-B', 'main', repo.baseSha]);
	commitPage(repo.root, repo.pagePath, '<p>local diverge</p>', 'feat: local diverge');

	expect(resolveMainRefFromSnapshot(repo.root)).toBe('refs/remotes/origin/main');
});
