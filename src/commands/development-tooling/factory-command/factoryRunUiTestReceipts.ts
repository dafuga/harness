import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { FactoryRunReceipt } from './factoryRun.types';

const requiredSteps =
	'load-target prepare-env run-target-steps check-handoff-seams run-baseline-compare diagnose-failures render-result-sheet gate-exit'.split(
		' '
	);

function failReceipt(message: string, code = 'TEST_FACTORY_FAILED'): never {
	throw Object.assign(new Error(message), { code });
}

function checkGate(receipt: FactoryRunReceipt, mock: boolean) {
	const passed = receipt.steps
		.filter((step) => step.status === 'passed')
		.map((step) => step.stepId);
	if (
		!isDeepStrictEqual(passed, requiredSteps) ||
		receipt.steps.some((step) => step.status === 'failed') ||
		!Number.isFinite(receipt.costUsd) ||
		receipt.costUsd < 0 ||
		receipt.costUsd > (mock ? 0 : 0.5) ||
		(mock && receipt.paidCalls !== 0)
	)
		failReceipt('TestFactory gate or budget failed');
}

export function checkedTestFactoryReceipt(
	receipt: FactoryRunReceipt,
	mode: string,
	outDir: string
) {
	const mock = mode === 'mock';
	const path = join(outDir, 'sub-factories', 'TestFactory', mode, 'run-receipt.json');
	if (
		receipt?.name !== 'TestFactory' ||
		receipt.mode !== mode ||
		receipt.flow !== (mock ? 'mock-test' : 'ai-test') ||
		receipt.status !== 'passed' ||
		receipt.stoppedAt ||
		receipt.receiptPath !== path
	)
		failReceipt('Missing or invalid TestFactory receipt for ' + mode);
	checkGate(receipt, mock);
	return {
		receiptPath: path,
		status: receipt.status,
		mode,
		costUsd: receipt.costUsd,
		paidCalls: receipt.paidCalls
	};
}
