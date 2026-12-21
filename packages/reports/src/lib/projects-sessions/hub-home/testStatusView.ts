import type { PreviewPartTestSummary } from '../../../components/projects-sessions/hub-home/previewHeader.types';
import type { TestStatusData, TestStatusInput } from './TestStatusFactory.types';
import type { TestStatusKind } from '../../../components/projects-sessions/hub-home/testRun.types';
import {
	requireTestCount as requireCount,
	requireTestRunCounts as requireRunCounts,
	requireTestSha as requireSha,
	testMatchOrNull as matchOrNull
} from '../../../components/projects-sessions/hub-home/testRunFormat';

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
