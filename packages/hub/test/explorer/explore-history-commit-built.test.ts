import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { readBuiltStatus } from '../../src/lib/explorer/readPartBuilt';
import { readCommitDetail } from '../../src/lib/explorer/readPartCommit';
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

function initRepo() {
	const root = makeDir('hub-history-repo-');
	git(root, 'init', '-b', 'main');
	git(root, 'config', 'user.name', 'Test Author');
	git(root, 'config', 'user.email', 'test@example.invalid');
	const pagePath = 'packages/hub/src/built/pages/DemoPage.svelte';
	const compPath = 'packages/hub/src/built/components/DemoCard.svelte';
	mkdirSync(join(root, 'packages/hub/src/built/pages'), { recursive: true });
	mkdirSync(join(root, 'packages/hub/src/built/components'), { recursive: true });
	writeFileSync(join(root, pagePath), '<main>v1</main>\n');
	writeFileSync(join(root, compPath), '<div>card v1</div>\n');
	git(root, 'add', '.');
	git(root, 'commit', '-m', 'feat: initial demo page (#101)');
	const baseSha = git(root, 'rev-parse', 'HEAD');

	writeFileSync(join(root, pagePath), '<main>v2</main>\n<p>more</p>\n');
	git(root, 'add', pagePath);
	git(root, 'commit', '-m', 'fix: update demo copy (#102)');
	const mainSha = git(root, 'rev-parse', 'HEAD');

	git(root, 'checkout', '-b', 'feat/demo-card');
	writeFileSync(join(root, compPath), '<div>card v2</div>\n');
	git(root, 'add', compPath);
	git(root, 'commit', '-m', 'feat: tweak card (#103)');
	const branchSha = git(root, 'rev-parse', 'HEAD');

	git(root, 'checkout', '--detach', baseSha);
	writeFileSync(join(root, pagePath), '<main>orphan</main>\n');
	git(root, 'add', pagePath);
	git(root, 'commit', '-m', 'chore: detached draft');
	const orphanSha = git(root, 'rev-parse', 'HEAD');

	git(root, 'checkout', 'main');
	return { root, pagePath, compPath, baseSha, mainSha, branchSha, orphanSha };
}

function makeSnapshot(pagePath: string, compPath: string): LiveProjectPartsSnapshot {
	return {
		project: 'Harness',
		source: 'live',
		counts: { pages: 1, components: 2, factories: 1, completeFactories: 0 },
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
		components: [
			{
				name: 'DemoCard',
				kind: 'component',
				group: 'demo',
				path: compPath,
				status: 'Source',
				usedBy: ['DemoPage']
			},
			{
				name: 'OrphanCard',
				kind: 'component',
				group: 'demo',
				path: 'packages/hub/src/built/components/OrphanCard.svelte',
				status: 'Source',
				usedBy: []
			}
		],
		factories: [
			{
				name: 'DemoFactory',
				summary: 'Planned demo factory',
				group: 'hub-operations',
				status: 'Design only',
				stepCount: 2,
				usedBy: ['DemoPage']
			}
		]
	};
}

afterEach(() => {
	while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

test('readPartHistory reads real git commits newest first with PR number and no author emails', () => {
	const repo = initRepo();
	const snapshot = makeSnapshot(repo.pagePath, repo.compPath);
	const res = readPartHistory({ root: repo.root, snapshot, part: 'DemoPage' });
	expect(res.ok).toBe(true);
	if (!res.ok) return;
	expect(res.data.part).toBe('DemoPage');
	expect(res.data.state).toBe('latest');
	expect(res.data.commits.map((c) => c.sha)).toEqual([repo.mainSha, repo.baseSha]);
	expect(res.data.commits[0]).toMatchObject({
		shortSha: repo.mainSha.slice(0, 7),
		author: 'Test Author',
		branch: 'main',
		isMain: true,
		pr: 102,
		tests: null
	});
	expect(JSON.stringify(res.data)).not.toContain('example.invalid');
});

test('readPartHistory reports behind count, branch state, and rejects unsafe or unknown parts', () => {
	const repo = initRepo();
	const snapshot = makeSnapshot(repo.pagePath, repo.compPath);
	const behind = readPartHistory({
		root: repo.root,
		snapshot,
		part: 'DemoPage',
		commit: repo.baseSha
	});
	expect(behind.ok && behind.data.state).toBe('behind');
	expect(behind.ok && behind.data.behindMain).toBe(1);

	const onBranch = readPartHistory({
		root: repo.root,
		snapshot,
		part: 'DemoCard',
		commit: repo.branchSha
	});
	expect(onBranch.ok && onBranch.data.state).toBe('branch');
	expect(onBranch.ok && onBranch.data.branch).toBe('feat/demo-card');
	expect(onBranch.ok && onBranch.data.pr).toBe(103);

	const bad = readPartHistory({ root: repo.root, snapshot, part: '../secret' });
	expect(bad.ok).toBe(false);
	if (!bad.ok) expect(bad.code).toBe('INVALID_PART');

	const missing = readPartHistory({ root: repo.root, snapshot, part: 'NoSuchPart' });
	expect(missing.ok).toBe(false);
	if (!missing.ok) expect(missing.code).toBe('PART_NOT_FOUND');
});

test('readCommitDetail returns real diff, range diff, orphan fallback, no-picture note and measures', () => {
	const repo = initRepo();
	const snapshot = makeSnapshot(repo.pagePath, repo.compPath);
	const historyDir = makeDir('hub-history-speed-');
	const row = (commit: string, bundleBytes: number, loadMs: number, recordedAt: string) =>
		JSON.stringify({
			version: 1,
			runId: 'r1',
			commit,
			pageId: 'DemoPage',
			device: 'desktop',
			width: 1440,
			height: 900,
			recordedAt,
			bundleBytes,
			loadMs,
			transferBytes: bundleBytes
		});
	writeFileSync(
		join(historyDir, 'speed.jsonl'),
		[
			row(repo.baseSha, 1000, 400, '2026-12-20T01:00:00Z'),
			row(repo.mainSha, 1250, 550, '2026-12-20T02:00:00Z')
		].join('\n')
	);

	const range = readCommitDetail({
		root: repo.root,
		snapshot,
		sha: repo.mainSha,
		from: repo.baseSha,
		to: repo.mainSha,
		part: 'DemoPage',
		historyDir
	});
	expect(range.ok).toBe(true);
	if (!range.ok) return;
	expect(range.data.range).toBe(true);
	expect(range.data.totalAdded).toBeGreaterThanOrEqual(2);
	expect(range.data.diff).toContain('+<p>more</p>');
	expect(range.data.screenshots).toMatchObject({
		status: 'none',
		message: 'No picture was taken for this commit.'
	});
	expect(range.data.measures).toMatchObject({
		status: 'measured',
		sizeDeltaBytes: 250,
		loadDeltaMs: 150
	});

	const orphan = readCommitDetail({
		root: repo.root,
		snapshot,
		sha: repo.orphanSha,
		part: 'DemoPage'
	});
	expect(orphan.ok).toBe(true);
	if (!orphan.ok) return;
	expect(orphan.data.onBranch).toBe(false);
	expect(orphan.data.nearestOnMain?.sha).toBe(repo.mainSha);
	expect(orphan.data.note).toContain('no longer on any branch');
});

test('readBuiltStatus handles not-compared, built-not-connected, building, and page percent built', () => {
	const repo = initRepo();
	const snapshot = makeSnapshot(repo.pagePath, repo.compPath);
	const res = readBuiltStatus({
		project: 'harness',
		root: repo.root,
		snapshot,
		comparisons: [{ part: 'DemoCard', matchPercent: 95 }]
	});
	expect(res.ok).toBe(true);
	if (!res.ok) return;
	const byId = new Map(res.data.parts.map((p) => [p.id, p]));
	expect(byId.get('DemoCard')).toMatchObject({
		status: 'built-matching',
		connected: true,
		matchPercent: 95,
		comparisonStatus: 'compared'
	});
	expect(byId.get('OrphanCard')).toMatchObject({
		connected: false,
		connectionNote: 'Built, not connected',
		comparisonStatus: 'not-compared',
		comparisonNote: 'Not compared'
	});
	expect(byId.get('DemoFactory')).toMatchObject({
		status: 'not-built',
		connected: true
	});
	expect(byId.get('DemoPage')).toMatchObject({
		percentBuilt: 50,
		builtParts: 1,
		totalParts: 2
	});
	expect(byId.get('DemoPage')?.stillToBuild.map((c) => c.id)).toEqual(['DemoFactory']);
	expect(res.data.notConnectedParts).toBe(1);
});
