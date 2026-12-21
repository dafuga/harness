import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { buildExploreGitSnapshot } from '../../src/lib/explorer/explorerGitSnapshot';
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
	expect(res.data.currentCommit).toBe(repo.mainSha);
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

test('readPartHistory without ?commit reports behind, branch, git-notes tests and rejects bad parts', () => {
	const repo = initHistoryRepo();
	const snapshot = makeDemoSnapshot(repo.pagePath, repo.compPath);
	execFileSync(
		'git',
		[
			'notes',
			'--ref=refs/notes/harness',
			'add',
			'-f',
			'-m',
			JSON.stringify({ passed: 4, failed: 1, total: 5, status: 'failed' }),
			repo.mainSha
		],
		{ cwd: repo.root }
	);
	const withNote = readPartHistory({ root: repo.root, snapshot, part: 'DemoPage' });
	expect(withNote.ok && withNote.data.commits[0].tests).toMatchObject({
		total: 5,
		passed: 4,
		failed: 1,
		status: 'failed'
	});

	execFileSync('git', ['checkout', '--detach', repo.baseSha], { cwd: repo.root, stdio: 'ignore' });
	const behind = readPartHistory({ root: repo.root, snapshot, part: 'DemoPage' });
	expect(behind.ok && behind.data.state).toBe('behind');
	expect(behind.ok && behind.data.behindMain).toBe(1);
	expect(behind.ok && behind.data.currentCommit).toBe(repo.baseSha);

	execFileSync('git', ['checkout', 'feat/demo-card'], { cwd: repo.root, stdio: 'ignore' });
	const onBranch = readPartHistory({ root: repo.root, snapshot, part: 'DemoCard' });
	expect(onBranch.ok && onBranch.data.state).toBe('branch');
	expect(onBranch.ok && onBranch.data.branch).toBe('feat/demo-card');
	expect(onBranch.ok && onBranch.data.pr).toBe(103);

	const bad = readPartHistory({ root: repo.root, snapshot, part: '../secret' });
	expect(!bad.ok && bad.code).toBe('INVALID_PART');
	const missing = readPartHistory({ root: repo.root, snapshot, part: 'NoSuchPart' });
	expect(!missing.ok && missing.code).toBe('PART_NOT_FOUND');
});

test('readCommitDetail resolves parent commit for single-commit measures and returns range diff', () => {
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
	const single = readCommitDetail({
		root: repo.root,
		snapshot,
		sha: repo.mainSha,
		part: 'DemoPage',
		historyDir
	});
	expect(single.ok).toBe(true);
	if (!single.ok) return;
	expect(single.data.range).toBe(false);
	expect(single.data.diff).toContain('+<p>more</p>');
	expect(single.data.screenshots).toMatchObject({
		status: 'none',
		message: 'No picture was taken for this commit.'
	});
	expect(single.data.measures).toMatchObject({
		status: 'measured',
		sizeDeltaBytes: 250,
		loadDeltaMs: 150
	});
	expect(single.data.measures.before?.commit).toBe(repo.baseSha);
});

test('readCommitDetail falls back to nearest on main and reports clear message without git', () => {
	const repo = initHistoryRepo();
	const snapshot = makeDemoSnapshot(repo.pagePath, repo.compPath);
	const orphan = readCommitDetail({
		root: repo.root,
		snapshot,
		sha: repo.orphanSha,
		part: 'DemoPage'
	});
	expect(orphan.ok && orphan.data.onBranch).toBe(false);
	expect(orphan.ok && orphan.data.nearestOnMain?.sha).toBe(repo.mainSha);
	expect(orphan.ok && orphan.data.note).toContain('no longer on any branch');

	const noGitRoot = makeTempDir('hub-no-git-');
	const unavail = readPartHistory({ root: noGitRoot, snapshot, part: 'DemoPage' });
	expect(unavail.ok).toBe(false);
	if (!unavail.ok) {
		expect(unavail.code).toBe('GIT_UNAVAILABLE');
		expect(unavail.message).toBe('History is only on a computer with the code');
	}
});

test('readBuiltStatus returns HEAD commit and handles not-compared, unused and percent built', () => {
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
	expect(res.data.commit).toBe(repo.mainSha);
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

test('readBuiltStatus surfaces persisted per-round design-match reports from .cache/harness/design-match', () => {
	const repo = initHistoryRepo();
	const snapshot = makeDemoSnapshot(repo.pagePath, repo.compPath);
	const res = readBuiltStatus({
		project: 'harness',
		root: repo.root,
		snapshot,
		designMatchReports: [
			{
				part: 'DemoPage',
				model: 'gemini-4-neon',
				targetPercent: 98,
				maxRounds: 5,
				status: 'matched',
				finalMatchPercent: 98.4,
				totalElapsedMs: 4200,
				recordedAt: '2026-12-21T09:30:00.000Z',
				rounds: [
					{
						round: 1,
						matchPercent: 74.0,
						elapsedMs: 1400,
						targetPercent: 98,
						targetMet: false
					},
					{
						round: 2,
						matchPercent: 98.4,
						elapsedMs: 2800,
						targetPercent: 98,
						targetMet: true
					}
				]
			}
		]
	});
	expect(res.ok).toBe(true);
	if (!res.ok) return;
	const page = res.data.parts.find((p) => p.id === 'DemoPage');
	expect(page?.matchPercent).toBe(98);
	expect(page?.designMatch?.rounds).toHaveLength(2);
	expect(page?.designMatch?.rounds[0]?.matchPercent).toBe(74);
});

test('deploy-time git snapshot serves built commit, history and commit detail without .git', () => {
	const repo = initHistoryRepo();
	const snapshot = makeDemoSnapshot(repo.pagePath, repo.compPath);
	const gitSnapshot = buildExploreGitSnapshot(repo.root, snapshot);
	expect(gitSnapshot).not.toBeNull();
	expect(gitSnapshot?.head?.commit).toBe(repo.mainSha);
	expect(JSON.stringify(gitSnapshot)).not.toContain('example.invalid');

	const noGitRoot = makeTempDir('hub-snapshot-no-git-');
	const built = readBuiltStatus({ project: 'harness', root: noGitRoot, snapshot, gitSnapshot });
	expect(built.ok && built.data.commit).toBe(repo.mainSha);

	const history = readPartHistory({
		root: noGitRoot,
		snapshot,
		part: 'DemoPage',
		gitSnapshot,
		limit: 1
	});
	expect(history.ok).toBe(true);
	if (history.ok) {
		expect(history.data.currentCommit).toBe(repo.mainSha);
		expect(history.data.commits).toHaveLength(1);
		expect(history.data.commits[0].pr).toBe(102);
		expect(history.data.state).toBe('latest');
	}
	const missingPart = readPartHistory({
		root: noGitRoot,
		snapshot,
		part: 'NoSuchPart',
		gitSnapshot
	});
	expect(!missingPart.ok && missingPart.code).toBe('PART_NOT_FOUND');

	const detail = readCommitDetail({
		root: noGitRoot,
		snapshot,
		sha: repo.mainSha.slice(0, 7),
		part: 'DemoPage',
		gitSnapshot
	});
	expect(detail.ok).toBe(true);
	if (detail.ok) {
		expect(detail.data.sha).toBe(repo.mainSha);
		expect(detail.data.note).toContain('computer with the code');
	}
	const missingCommit = readCommitDetail({
		root: noGitRoot,
		snapshot,
		sha: 'deadbeef',
		part: 'DemoPage',
		gitSnapshot
	});
	expect(!missingCommit.ok && missingCommit.code).toBe('COMMIT_NOT_FOUND');
});
