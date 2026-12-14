// @harness-uid u_llepzcvbn7
import type { FactorySpec, FactoryStep } from '../../validators/factory-spec/FactorySpec.types';
import type {
	FactoryRunResult,
	FactoryRunStepReceipt
} from '../factory-line/FactoryLineRunner.types';
import type {
	FactoryRunSummary,
	FactoryRunSummaryMeta,
	FactoryStepRunStatus,
	FactoryStepRunSummary
} from './FactoryRunSummary.types';

/**
 * Turn a finished line run into one `runs.jsonl` record: per step, its model, status,
 * attempts, cost and wall time across its branches, in the factory's step order.
 * @pure
 */
export function summarizeFactoryRun(
	spec: FactorySpec,
	result: FactoryRunResult,
	meta: FactoryRunSummaryMeta
): FactoryRunSummary {
	return {
		factory: spec.name,
		runId: result.runId,
		mode: meta.mode,
		commit: meta.commit,
		recordedAt: meta.recordedAt,
		status: result.status,
		spentUsd: roundUsd(result.spentUsd),
		steps: spec.steps.map((step) =>
			summarizeStep(
				step,
				result.receipts.filter((receipt) => receipt.stepId === step.id)
			)
		)
	};
}

function summarizeStep(
	step: FactoryStep,
	receipts: FactoryRunStepReceipt[]
): FactoryStepRunSummary {
	const started = Math.min(...receipts.map((receipt) => receipt.startedAt));
	const finished = Math.max(...receipts.map((receipt) => receipt.finishedAt));
	return {
		stepId: step.id,
		kind: step.kind,
		...(step.kind === 'ai' ? { model: step.ai.model, effort: step.ai.effort } : {}),
		status: stepStatus(receipts),
		branches: receipts.length,
		attempts: receipts.reduce((sum, receipt) => sum + receipt.attempts, 0),
		costUsd: roundUsd(receipts.reduce((sum, receipt) => sum + receipt.costUsd, 0)),
		durationMs: receipts.length === 0 ? 0 : finished - started
	};
}

function stepStatus(receipts: FactoryRunStepReceipt[]): FactoryStepRunStatus {
	if (receipts.length === 0) return 'skipped';
	if (receipts.some((receipt) => receipt.result === 'failed')) return 'failed';
	if (receipts.some((receipt) => receipt.result === 'cancelled')) return 'cancelled';
	return 'passed';
}

function roundUsd(value: number): number {
	return Math.round(value * 1e6) / 1e6;
}
