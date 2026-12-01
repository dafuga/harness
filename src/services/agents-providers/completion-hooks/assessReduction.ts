// @harness-uid u_xghv2ih7cg
import { completionHooksConfig } from '../../../configs/agents-providers/completionHooksConfig';
import { join } from 'node:path';
import { runTaskCheck } from '../module-task-worker-service/taskCheck';
import { CompletionCheckError } from './CompletionCheckError';
import { requireNondecreasingCoverage } from './lcovCoverage';
import { moduleCompletionMeasurement } from './moduleCompletionMeasurement';
import type { CompletionCheck, CompletionReceipt, ModuleMeasurement } from './completionRun.types';
import type {
	ModuleCandidate,
	ModuleCompletionInput,
	ModuleReductionAssessment
} from './moduleCompletion.types';

/**
 * Read the baseline's size, tests and coverage. A task whose declared check passed does not depend
 * on this optional reading: when it is unavailable, the reduction is skipped and the original kept.
 */
export async function measureBaseline(
	candidate: ModuleCandidate,
	receipt: CompletionReceipt,
	measure: ModuleReductionAssessment['measure']
): Promise<boolean> {
	try {
		await moduleCompletionMeasurement(
			measure,
			candidate.base,
			join(candidate.reportDirectory, 'before'),
			(reading) => (receipt.before = reading)
		);
		return true;
	} catch (error) {
		const { task } = candidate.input;
		const optional = task.check && !candidate.input.context.signal.aborted;
		if (!optional || !(error instanceof CompletionCheckError)) throw error;
		receipt.reason = error.message;
		return false;
	}
}

/** A measured candidate must retain coverage and clear the baseline's checks to be applied. */
export async function assessReduction(
	candidate: ModuleCandidate,
	assessment: ModuleReductionAssessment
): Promise<boolean> {
	const { input } = candidate;
	const { proposed, paths, receipt, measure } = assessment;
	input.context.signal.throwIfAborted();
	if (!paths.length && proposed === candidate.base && receipt.before?.coverage) {
		receipt.after = receipt.before;
		receipt.disposition = 'unchanged';
		return true;
	}
	try {
		await moduleCompletionMeasurement(
			measure,
			proposed,
			join(candidate.reportDirectory, 'after'),
			(reading) => (receipt.after = reading)
		);
		const { before, after } = receipt;
		const tests = input.task.verificationFiles ?? [];
		requireNondecreasingCoverage(
			before!.coverage!,
			after!.coverage!,
			paths.filter((path) => !tests.includes(path))
		);
		if (!paths.length) {
			receipt.disposition = 'unchanged';
			return true;
		}
		requireBothByteTotals(before!, after!);
		await verifyCandidateCheck(candidate, assessment, after!);
		return true;
	} catch (error) {
		if (input.context.signal.aborted || !(error instanceof CompletionCheckError)) throw error;
		receipt.reason = error.message;
		return false;
	}
}

function requireBothByteTotals(before: ModuleMeasurement, after: ModuleMeasurement): void {
	if (after.bytes.source >= before.bytes.source || after.bytes.tests >= before.bytes.tests)
		throw new CompletionCheckError('The candidate did not reduce both source and test bytes.');
}

async function verifyCandidateCheck(
	{ input, scratch }: ModuleCandidate,
	{ measure, receipt }: ModuleReductionAssessment,
	after: ModuleMeasurement
): Promise<void> {
	if (!input.task.check) return;
	if (measure.declaredCoverage && after.testDurationMs !== undefined) {
		receipt.candidateCheck = { status: 'passed', exitCode: 0, durationMs: after.testDurationMs };
		return;
	}
	const { receipt: check } = await runTaskCheck(
		input.task.check,
		scratch.root,
		input.context.signal
	);
	receipt.candidateCheck = check;
	if (check.status !== 'passed')
		throw new CompletionCheckError(
			`The candidate's declared check ended with status ${check.status}.`
		);
}

/** The built-in reduction must shrink both byte totals. A test-only allowlist has zero source bytes. */
export function verificationOnlyReduction(
	input: ModuleCompletionInput,
	check: CompletionCheck
): boolean {
	const { task, result } = input;
	return (
		check.name === completionHooksConfig.reduce &&
		check.prompt ===
			completionHooksConfig.checks.find(({ name }) => name === completionHooksConfig.reduce)
				?.prompt &&
		result.checkRounds?.at(-1)?.status === 'passed' &&
		task.module.files.every((file) => task.verificationFiles?.includes(file))
	);
}
