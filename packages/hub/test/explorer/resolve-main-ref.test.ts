import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { resolveMainRef } from '../../src/lib/explorer/explorerGit';
import { buildExploreGitSnapshot } from '../../src/lib/explorer/explorerGitSnapshot';
import {
	readSnapshotHead,
	resolveMainRef as resolveSnapshotMainRef
} from '../../src/lib/explorer/explorerGitSnapshotFs';
import { readBuiltStatus } from '../../src/lib/explorer/readPartBuilt';
import { readPartHistory } from '../../src/lib/explorer/readPartHistory';
import type { LiveProjectPartsSnapshot } from '../../src/lib/explorer/readLiveProjectParts.types';

const tempDirs: string[] = [];

function makeDir(prefix: string): string {
	const dir = mkdtempSync(join(tmpdir(), prefix));
	tempDirs.push(dir);
	return dir;
}

function git(cwd: string, ...args: string[]): string {
	return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

function initOriginMainRepo() {
	const root = makeDir('hub-origin-main-');
	git(root, 'init', '-b', 'main');
	git(root, 'config', 'user.name', 'Test Author');
	git(root, 'config', 'user.email', 'test@example.invalid');
	const pagePath = 'packages/hub/src/built/pages/DemoPage.svelte';
	mkdirSync(join(root, 'packages/hub/src/built/pages'), { recursive: true });
	writeFileSync(join(root, pagePath), '<main>old local main</main>\n');
	git(root, 'add', '.');
	git(root, 'commit', '-m', 'feat: old local main (#1)');
	const oldMainSha = git(root, 'rev-parse', 'HEAD');

	writeFileSync(join(root, pagePath), '<main>newer origin main</main>\n');
	git(root, 'add', pagePath);
	git(root, 'commit', '-m', 'feat: newer origin main (#2)');
	const originMainSha = git(root, 'rev-parse', 'HEAD');
	git(root, 'update-ref', 'refs/remotes/origin/main', originMainSha);
	git(root, 'update-ref', 'refs/heads/main', oldMainSha);
	git(root, 'checkout', '--detach', originMainSha);

	const snapshot: LiveProjectPartsSnapshot = {
		project: 'Harness',
		source: 'live',
		counts: { pages: 1, components: 0, factories: 0, completeFactories: 0 },
		pages: [
			{
				name: 'DemoPage',
				kind: 'page',
				group: 'pages',
				path: pagePath,
				status: 'Live',
				usedBy: ['/demo']
			}
		],
		components: [],
		factories: []
	};
	return { root, pagePath, oldMainSha, originMainSha, snapshot };
}

afterEach(() => {
	while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

test('resolveMainRef prefers origin/main when local main is behind and classifies commit as main', () => {
	const repo = initOriginMainRepo();
	expect(resolveMainRef).toBe(resolveSnapshotMainRef);
	expect(resolveMainRef(repo.root)).toBe('refs/remotes/origin/main');
	expect(readSnapshotHead(repo.root, 'refs/remotes/origin/main')?.branch).toBe('main');

	const history = readPartHistory({ root: repo.root, snapshot: repo.snapshot, part: 'DemoPage' });
	expect(history.ok).toBe(true);
	if (history.ok) {
		expect(history.data.state).toBe('latest');
		expect(history.data.branch).toBe('main');
		expect(history.data.commits[0]).toMatchObject({
			sha: repo.originMainSha,
			branch: 'main',
			isMain: true
		});
	}

	const built = readBuiltStatus({ project: 'harness', root: repo.root, snapshot: repo.snapshot });
	expect(built.ok && built.data.branch).toBe('main');

	const gitSnapshot = buildExploreGitSnapshot(repo.root, repo.snapshot);
	expect(gitSnapshot?.head?.branch).toBe('main');
	expect(gitSnapshot?.parts.DemoPage?.commits[0]).toMatchObject({
		sha: repo.originMainSha,
		branch: 'main',
		isMain: true
	});
});

test('resolveMainRef keeps local main when origin/main is an ancestor of local main', () => {
	const repo = initOriginMainRepo();
	git(repo.root, 'update-ref', 'refs/remotes/origin/main', repo.oldMainSha);
	git(repo.root, 'update-ref', 'refs/heads/main', repo.originMainSha);
	expect(resolveMainRef(repo.root)).toBe('refs/heads/main');

	git(repo.root, 'update-ref', 'refs/remotes/origin/main', repo.originMainSha);
	expect(resolveMainRef(repo.root)).toBe('refs/heads/main');
});
