import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { readBuiltStatus } from '../../src/lib/explorer/readPartBuilt';
import { readCommitDetail } from '../../src/lib/explorer/readPartCommit';
import { readPartHistory } from '../../src/lib/explorer/readPartHistory';
import {
	cleanTempDirs,
	initHistoryRepo,
	makeDemoSnapshot,
	makeTempDir,
	speedRow
} from './explore-history-commit-built.fixture';

afterEach(cleanTempDirs);

test('readPartHistory reads real git commits newest first with PR number and no author emails', () => {
	const repo = initHistoryRepo();
	const snapshot = makeDemoSnapshot(repo.pagePath, repo.compPath);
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
	const repo = initHistoryRepo();
	const snapshot = makeDemoSnapshot(repo.pagePath, repo.compPath);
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

test('readCommitDetail returns range diff, no-picture note and speed measure deltas', () => {
	const repo = initHistoryRepo();
	const snapshot = makeDemoSnapshot(repo.pagePath, repo.compPath);
	const historyDir = makeTempDir('hub-history-speed-');
	writeFileSync(
		join(historyDir, 'speed.jsonl'),
		[
			speedRow(repo.baseSha, 1000, 400, '2026-12-20T01:00:00Z'),
			speedRow(repo.mainSha, 1250, 550, '2026-12-20T02:00:00Z')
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
});

test('readCommitDetail falls back to nearest commit on main for detached commits', () => {
	const repo = initHistoryRepo();
	const snapshot = makeDemoSnapshot(repo.pagePath, repo.compPath);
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

test('readBuiltStatus handles not-compared, built-not-connected, and page percent built', () => {
	const repo = initHistoryRepo();
	const snapshot = makeDemoSnapshot(repo.pagePath, repo.compPath);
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
	expect(byId.get('DemoFactory')).toMatchObject({ status: 'not-built', connected: true });
	expect(byId.get('DemoPage')).toMatchObject({ percentBuilt: 50, builtParts: 1, totalParts: 2 });
	expect(byId.get('DemoPage')?.stillToBuild.map((c) => c.id)).toEqual(['DemoFactory']);
	expect(res.data.notConnectedParts).toBe(1);
});
