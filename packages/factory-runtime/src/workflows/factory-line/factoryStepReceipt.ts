// @harness-uid u_33wdnai6z3
import type { FactoryStep } from '../../validators/factory-spec/FactorySpec.types';
import type {
	FactoryAttemptsOutcome,
	FactoryBranchTask,
	FactoryLineRun,
	FactoryReceiptTiming
} from './factoryLineRun.types';
import type { FactoryBranchView, FactoryRunStepReceipt } from './FactoryLineRunner.types';

export function buildStepReceipt(
	run: FactoryLineRun,
	step: FactoryStep,
	task: FactoryBranchTask,
	outcome: FactoryAttemptsOutcome & FactoryReceiptTiming
): FactoryRunStepReceipt {
	const finishedAt = run.clock.now();
	return {
		runId: run.runId,
		factory: run.spec.name,
		key: task.key,
		stepId: step.id,
		...(task.index === undefined ? {} : { index: task.index }),
		inputsHash: outcome.inputsHash,
		output: outcome.output,
		costUsd: outcome.costUsd,
		attempts: outcome.attempts,
		...(outcome.passedRung === undefined ? {} : { passedRung: outcome.passedRung }),
		...(outcome.passedRungIndex === undefined ? {} : { passedRungIndex: outcome.passedRungIndex }),
		...(outcome.rungHistory === undefined ? {} : { rungHistory: outcome.rungHistory }),
		startedAt: outcome.startedAt,
		finishedAt,
		durationMs: finishedAt - outcome.startedAt,
		result: outcome.status,
		...(outcome.error === undefined ? {} : { error: outcome.error })
	};
}

export function branchView(receipt: FactoryRunStepReceipt): FactoryBranchView {
	return {
		key: receipt.key,
		stepId: receipt.stepId,
		...(receipt.index === undefined ? {} : { index: receipt.index }),
		status: receipt.result,
		output: receipt.output,
		...(receipt.error === undefined ? {} : { error: receipt.error })
	};
}

/** The last receipt per branch, kept only when it passed: the ones a resumed run may reuse. */
export function reusableReceipts(
	receipts: FactoryRunStepReceipt[]
): Map<string, FactoryRunStepReceipt> {
	const latest = new Map<string, FactoryRunStepReceipt>();
	for (const receipt of receipts) latest.set(receipt.key, receipt);
	return new Map([...latest].filter(([, receipt]) => receipt.result === 'passed'));
}
