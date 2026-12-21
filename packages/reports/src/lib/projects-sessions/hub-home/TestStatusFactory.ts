import type { PreviewPartTestSummary } from '../../../components/projects-sessions/hub-home/previewHeader.types';
import type { PartHistoryWireResponse, PartCommitWireSummary } from './PartsHistoryFactory.types';
import type {
	TestRunRow,
	TestRunRowOptions,
	TestStatusData,
	TestStatusInput
} from './TestStatusFactory.types';
import type { TestStatusKind } from '../../../components/projects-sessions/hub-home/testRun.types';
import {
	requireTestCount as requireCount,
	requireTestRunCounts as requireRunCounts,
	requireTestSha as requireSha,
	testMatchOrNull as matchOrNull
} from '../../../components/projects-sessions/hub-home/testRunFormat';

export type * from './TestStatusFactory.types';

function resolveStatus(input: TestStatusInput): TestStatusKind {
	if (input.running) return 'testing';
	if (!input.run) return 'not-tested';
	if (input.run.total - input.run.passed > 0) return 'failing';
	return 'tested';
}

function pickRun(input: TestStatusInput): { id: string | number | null; at: string | null } {
	const id =
		input.running && input.runningRunId != null ? input.runningRunId : (input.run?.id ?? null);
	const at = input.running && input.runningAt != null ? input.runningAt : (input.run?.at ?? null);
	return { id, at };
}

function runCore(input: TestStatusInput) {
	const picked = pickRun(input);
	const run = input.run ?? null;
	return {
		runId: picked.id,
		runAt: picked.at,
		runDuration: run?.duration ?? null,
		passed: run?.passed,
		total: run?.total,
		failingNames: run?.failingNames ?? [],
		matchPercent: matchOrNull(run?.matchPercent ?? input.matchPercent)
	};
}

function checkedBehind(input: TestStatusInput): number | null {
	const run = input.run ?? null;
	if (run) requireRunCounts(run.passed, run.total);
	return input.behindCount == null ? null : requireCount(input.behindCount, 'commits behind');
}

function staleFields(
	status: TestStatusKind,
	input: TestStatusInput,
	behind: number | null
): { lastTestedSha: string | null; behindCount: number | null; previousPassingSha: string | null } {
	const stale = status === 'not-tested';
	return {
		lastTestedSha:
			stale && input.lastTestedSha ? requireSha(input.lastTestedSha, 'last tested') : null,
		behindCount: stale ? behind : null,
		previousPassingSha: input.previousPassingSha
			? requireSha(input.previousPassingSha, 'previous passing')
			: null
	};
}

/** @pure Map one part test input into TestStatusData consumed by TestStatusBadge. */
export function toTestStatusData(input: TestStatusInput): TestStatusData {
	const behind = checkedBehind(input);
	const status = resolveStatus(input);
	return {
		status,
		visual: input.visual,
		currentSha: requireSha(input.currentSha, 'current version'),
		currentMessage: input.currentMessage ?? null,
		...runCore(input),
		...staleFields(status, input, behind),
		designMatchLabel: input.designMatchLabel ?? null
	};
}

/** @pure Map inspector test summary counts into TestStatusData for the badge variant. */
export function testStatusFromSummary(
	summary: PreviewPartTestSummary,
	options: { visual: boolean; currentSha: string; running?: boolean }
): TestStatusData {
	requireRunCounts(summary.passed, summary.total);
	const summarySha = summary.sha ? requireSha(summary.sha, 'tested') : null;
	const currentSha = requireSha(options.currentSha, 'current version');
	const onCurrent = !summarySha || summarySha === currentSha;
	return toTestStatusData({
		visual: options.visual,
		currentSha,
		running: Boolean(options.running),
		run: onCurrent ? { passed: summary.passed, total: summary.total } : null,
		lastTestedSha: onCurrent ? null : summarySha
	});
}

function rowStatus(
	commit: PartCommitWireSummary,
	options: TestRunRowOptions
): TestRunRow['status'] {
	if (!commit.tests) return 'none';
	if (options.runningSha === commit.sha) return 'testing';
	if (commit.tests.failed > 0) return 'failing';
	return 'tested';
}

/** @pure Map part history commits into TestRunList rows, newest first. */
export function toTestRunRows(
	raw: PartHistoryWireResponse,
	options: TestRunRowOptions
): TestRunRow[] {
	for (const commit of raw.commits) requireSha(commit.sha, 'commit');
	return raw.commits.map((commit) => {
		const tests = commit.tests;
		if (tests) requireRunCounts(tests.passed, tests.total);
		const status = rowStatus(commit, options);
		return {
			sha: commit.sha,
			message: commit.message,
			time: commit.time,
			status,
			runId: options.runIdBySha?.[commit.sha] ?? null,
			passed: tests?.passed,
			total: tests?.total,
			matchPercent:
				status === 'tested' || status === 'failing'
					? matchOrNull(options.matchBySha?.[commit.sha])
					: null,
			isCurrent: raw.currentCommit != null && commit.sha === raw.currentCommit
		};
	});
}

function lastTestedOf(
	raw: PartHistoryWireResponse,
	currentIdx: number
): { sha: string | null; behind: number | null } {
	const lastIdx = raw.commits.findIndex((c, idx) => idx > currentIdx && c.tests != null);
	if (lastIdx < 0) return { sha: null, behind: null };
	return { sha: raw.commits[lastIdx].sha, behind: lastIdx - currentIdx };
}

function previousPassingOf(raw: PartHistoryWireResponse, currentIdx: number): string | null {
	const idx = raw.commits.findIndex(
		(c, i) => i > currentIdx && c.tests != null && c.tests.failed === 0
	);
	return idx >= 0 ? raw.commits[idx].sha : null;
}

interface HistoryOptions {
	readonly visual: boolean;
	readonly matchBySha?: Readonly<Record<string, number | null>>;
	readonly runIdBySha?: Readonly<Record<string, string | number | null>>;
	readonly running?: boolean;
	readonly runningRunId?: string | number | null;
	readonly runningAt?: string | null;
	readonly designMatchLabel?: string | null;
}

function historyRunOf(current: PartCommitWireSummary, options: HistoryOptions) {
	const tests = current.tests;
	if (!tests) return null;
	return {
		id: options.runIdBySha?.[current.sha] ?? null,
		at: current.time,
		passed: tests.passed,
		total: tests.total,
		matchPercent: options.matchBySha?.[current.sha] ?? null
	};
}

function historyInputOf(
	raw: PartHistoryWireResponse,
	currentIdx: number,
	options: HistoryOptions
): TestStatusInput {
	const current = raw.commits[currentIdx];
	const tests = current.tests;
	const last = tests ? { sha: null, behind: null } : lastTestedOf(raw, currentIdx);
	return {
		visual: options.visual,
		currentSha: current.sha,
		currentMessage: current.message,
		running: Boolean(options.running),
		runningRunId: options.runningRunId ?? options.runIdBySha?.[current.sha] ?? null,
		runningAt: options.runningAt ?? current.time,
		run: historyRunOf(current, options),
		matchPercent: last.sha ? (options.matchBySha?.[last.sha] ?? null) : null,
		lastTestedSha: last.sha,
		behindCount: last.behind,
		previousPassingSha: previousPassingOf(raw, currentIdx),
		designMatchLabel: options.designMatchLabel ?? null
	};
}

/** @pure Derive TestStatusData for a part from its history wire payload. */
export function testStatusFromHistory(
	raw: PartHistoryWireResponse,
	options: HistoryOptions
): TestStatusData {
	const found = raw.currentCommit ? raw.commits.findIndex((c) => c.sha === raw.currentCommit) : 0;
	const currentIdx = found >= 0 ? found : 0;
	const current = raw.commits[currentIdx] ?? raw.commits[0];
	if (!current) throw new Error('Invalid part history: no commits to test');
	requireSha(current.sha, 'current version');
	if (current.tests) requireRunCounts(current.tests.passed, current.tests.total);
	return toTestStatusData(historyInputOf(raw, currentIdx, options));
}
