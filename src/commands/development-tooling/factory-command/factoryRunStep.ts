// @harness-uid u_kw7hf3onif
import type { FactoryStep } from '../../../../packages/factory-runtime/src';
import { attemptLimit } from '../../../../packages/factory-runtime/src/workflows/factory-line/factoryLinePlan';
import type { FactoryRunStepReceipt } from './factoryRun.types';
import { factoryRunDeps } from './factoryRunDeps';
import type { FactoryStepRun } from './factoryRunStep.types';

function errorCode(error: unknown): string | undefined {
	const code = (error as { code?: unknown } | null)?.code;
	return typeof code === 'string' ? code : undefined;
}

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** One call of the step's `execute<Name>` with fresh deps; a non-object result is refused. */
async function attemptStep(run: FactoryStepRun): Promise<Record<string, unknown>> {
	const deps = factoryRunDeps({
		...run.deps,
		model: run.loaded.model,
		actions: run.loaded.actions
	});
	const result = await run.loaded.fn(run.input, deps);
	if (!isRecord(result)) {
		throw Object.assign(new Error('E_BAD_OUTPUT: step returned no outputs object'), {
			code: 'E_BAD_OUTPUT'
		});
	}
	return result;
}

/**
 * Runs one step through its tries (factory-runtime attemptLimit: retries.maxAttempts or retry:N).
 * Only an error without a `code` is retried: a coded error is the step's own refusal and stands.
 */
export async function runFactoryRunStep(
	run: FactoryStepRun
): Promise<{ receipt: FactoryRunStepReceipt; outputs: Record<string, unknown> }> {
	const { step, tally } = run.deps;
	const limit = attemptLimit(step as unknown as FactoryStep);
	const before = tally.costUsd;
	let last: unknown;
	for (let attempt = 1; attempt <= limit; attempt += 1) {
		try {
			const outputs = await attemptStep(run);
			const costUsd = tally.costUsd - before;
			const receipt = { stepId: step.id, status: 'passed' as const, attempts: attempt, costUsd };
			return { receipt: { ...receipt, outputs: Object.keys(outputs) }, outputs };
		} catch (error) {
			last = error;
			if (errorCode(error) || attempt === limit) {
				const receipt: FactoryRunStepReceipt = {
					stepId: step.id,
					status: 'failed',
					attempts: attempt,
					costUsd: tally.costUsd - before,
					outputs: [],
					error: errorText(error),
					errorCode: errorCode(error)
				};
				return { receipt, outputs: {} };
			}
			await run.sleep(step.retries?.backoffMs ?? 0);
		}
	}
	throw last;
}
