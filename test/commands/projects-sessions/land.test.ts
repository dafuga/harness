import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { LandCommand, parsePrNumber } from '../../../src/commands/projects-sessions/LandCommand';
import {
	LandFailedError,
	landPullRequest
} from '../../../src/workflows/projects-sessions/landPullRequest';
import { BaseMovedError } from '../../../src/workflows/projects-sessions/land-pull-request/landGitAdapter';
import {
	parseUnitReceipt,
	readBranchLastTested,
	recordBranchLastTested
} from '../../../src/workflows/projects-sessions/land-pull-request/landUnitRunner';
import {
	base1,
	base2,
	createMockLandDeps,
	head1,
	head2,
	lastMain,
	mergeSha,
	tree1,
	tree2
} from './land.fixture';

afterEach(() => {
	vi.restoreAllMocks();
});

test('lands a green PR using main last tested commit, merges with squash, updates history, and notes tracker', async () => {
	const mock = createMockLandDeps({ lastTested: lastMain });
	const result = await landPullRequest({ pr: 42, item: 'kprajw' }, mock.deps);

	expect(result.status).toBe('merged');
	expect(result.mergeSha).toBe(mergeSha);
	expect(result.testsRun).toBe(2);
	expect(result.testsTotal).toBe(3);
	expect(result.testsCached).toBe(1);
	expect(result.historyUpdated).toBe(true);
	expect(mock.units.runUnits).toHaveBeenCalledWith({
		worktree: '/tmp/wt-mock',
		commit: head1,
		base: lastMain,
		full: undefined,
		share: undefined
	});
	expect(mock.git.mergePull).toHaveBeenCalledWith('dafuga/harness', 42, head1);
	expect(mock.git.pushBranch).not.toHaveBeenCalled();
	expect(mock.recorded).toEqual([{ branch: 'main', head: mergeSha }]);
	expect(mock.notes).toHaveLength(1);
	expect(mock.notes[0]?.text).toContain('2/3 units run, 1 cached');
	expect(mock.notes[0]?.text).toContain(mergeSha.slice(0, 7));
	expect(mock.git.removeWorktree).toHaveBeenCalledWith('/tmp/wt-mock');
});

test('--skip-tests bypasses unit execution, records tests skipped by <who>, and does not advance tested history', async () => {
	const mock = createMockLandDeps({ lastTested: lastMain });
	const result = await landPullRequest(
		{ pr: 42, item: 'kprajw', skipTests: true, by: 'Daniel' },
		mock.deps
	);

	expect(mock.units.runUnits).not.toHaveBeenCalled();
	expect(mock.git.mergePull).toHaveBeenCalledWith('dafuga/harness', 42, head1);
	expect(mock.recorded).toEqual([]);
	expect(result.skippedTests).toBe(true);
	expect(result.skippedBy).toBe('Daniel');
	expect(result.historyUpdated).toBe(false);
	expect(mock.notes[0]?.text).toContain('tests skipped by Daniel');
	expect(mock.notes[0]?.text).toContain(mergeSha.slice(0, 7));
});

test('retries on base moved by rebasing onto the new base and re-testing only the new delta', async () => {
	const mock = createMockLandDeps({ lastTested: lastMain });
	let attempt = 0;
	mock.git.rebase.mockImplementation(async () => {
		attempt++;
		return attempt === 1 ? { head: head1, rebased: false } : { head: head2, rebased: true };
	});
	mock.git.treeSha.mockImplementation(async (_wt, commit) => (commit === head1 ? tree1 : tree2));
	mock.git.mergePull.mockImplementationOnce(async () => {
		mock.setBase(base2);
		throw new BaseMovedError('base branch was modified');
	});
	mock.units.runUnits.mockImplementation(async (req) => ({
		head: req.commit,
		tree: req.commit === head1 ? tree1 : tree2,
		base: req.base,
		passed: true,
		total: 1,
		cached: req.commit === head2 ? 1 : 0,
		elapsedMs: 400,
		rows: req.commit === head2 ? [] : [{ id: 'unit.a', elapsedMs: 400 }]
	}));

	const result = await landPullRequest({ pr: 42, item: 'kprajw' }, mock.deps);

	expect(result.attempts).toBe(2);
	expect(result.headSha).toBe(head2);
	expect(result.rebased).toBe(true);
	expect(mock.units.runUnits).toHaveBeenNthCalledWith(
		1,
		expect.objectContaining({ commit: head1, base: lastMain })
	);
	expect(mock.units.runUnits).toHaveBeenNthCalledWith(
		2,
		expect.objectContaining({ commit: head2, base: base1 })
	);
	expect(mock.git.pushBranch).toHaveBeenCalledWith('/tmp/wt-mock', 'feat/small', head1);
	expect(mock.git.mergePull).toHaveBeenLastCalledWith('dafuga/harness', 42, head2);
});

test('on red units, posts failing units and diffs to tracker item and does not push or merge', async () => {
	const mock = createMockLandDeps({
		lastTested: lastMain,
		receipt: {
			passed: false,
			total: 2,
			cached: 0,
			rows: [
				{ id: 'unit.ok', elapsedMs: 100 },
				{
					id: 'component-home-default-phone',
					elapsedMs: 500,
					match: 81.25,
					error: 'pixel mismatch'
				}
			]
		}
	});
	mock.git.rebase.mockResolvedValue({ head: head1, rebased: true });

	await expect(landPullRequest({ pr: 42, item: 'kprajw' }, mock.deps)).rejects.toThrow(
		LandFailedError
	);
	expect(mock.git.pushBranch).not.toHaveBeenCalled();
	expect(mock.git.mergePull).not.toHaveBeenCalled();
	expect(mock.recorded).toEqual([]);
	expect(mock.notes).toHaveLength(1);
	expect(mock.notes[0]?.text).toContain('not merged');
	expect(mock.notes[0]?.text).toContain('component-home-default-phone');
	expect(mock.notes[0]?.text).toContain('81.25%');
	expect(mock.notes[0]?.text).toContain('pixel mismatch');
	expect(mock.notes[0]?.text).toContain('src/a.ts');
});

test('--accept-tolerances merges visual diffs while still blocking contract unit failures', async () => {
	const visual = createMockLandDeps({
		receipt: {
			passed: false,
			total: 2,
			cached: 0,
			rows: [
				{ id: 'unit.ok', elapsedMs: 100 },
				{
					id: 'component-home-default-phone',
					elapsedMs: 300,
					match: 88.5,
					designPassed: false,
					error: 'below 90% target'
				}
			]
		}
	});
	const merged = await landPullRequest(
		{ pr: 42, item: 'kprajw', acceptTolerances: true, by: 'Daniel' },
		visual.deps
	);
	expect(merged.acceptedTolerances).toBe(true);
	expect(merged.toleratedUnits).toEqual(['component-home-default-phone']);
	expect(merged.historyUpdated).toBe(false);
	expect(visual.notes[0]?.text).toContain('tolerances accepted by Daniel');

	const contractFail = createMockLandDeps({
		receipt: {
			passed: false,
			total: 1,
			cached: 0,
			rows: [{ id: 'desktop.module.foo', elapsedMs: 50, error: 'contract mismatch' }]
		}
	});
	await expect(
		landPullRequest(
			{ pr: 42, item: 'kprajw', acceptTolerances: true, by: 'Daniel' },
			contractFail.deps
		)
	).rejects.toThrow(LandFailedError);
	expect(contractFail.git.mergePull).not.toHaveBeenCalled();
});

test('LandCommand formats JSON output on success and validates PR numbers', async () => {
	expect(parsePrNumber('#123')).toBe(123);
	expect(() => parsePrNumber('abc')).toThrow(/Expected a PR number/);

	const log = vi.spyOn(console, 'log').mockImplementation(() => {});
	const mock = createMockLandDeps();
	const code = await new LandCommand().run('#42', { json: true }, mock.deps);
	expect(code).toBe(0);
	expect(JSON.parse(String(log.mock.calls[0]?.[0]))).toMatchObject({
		status: 'merged',
		pr: 42,
		mergeSha
	});
});

test('branch history storage and unit receipt parser handle pinned commits cleanly', () => {
	const dir = mkdtempSync(join(tmpdir(), 'harness-land-history-'));
	try {
		expect(readBranchLastTested(dir, 'main')).toBeUndefined();
		recordBranchLastTested(dir, 'main', mergeSha);
		expect(readBranchLastTested(dir, 'main')).toBe(mergeSha);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
	const validLine = JSON.stringify({
		head: head1,
		tree: tree1,
		passed: true,
		total: 1,
		cached: 0,
		elapsedMs: 50,
		rows: [{ id: 'unit.a', elapsedMs: 50 }]
	});
	expect(parseUnitReceipt(`some noise\n${validLine}`, head1)?.passed).toBe(true);
	expect(parseUnitReceipt(validLine, head2)).toBeUndefined();
});
