// @harness-uid u_iyhkqpgcv7
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { classifyFactoryStep } from '../../../../packages/factory-runtime/src/workflows/factory-optimizer/classifyFactoryStep';
import { FactoryOptimizerError } from '../../../../packages/factory-runtime/src/workflows/factory-optimizer/FactoryOptimizerError';
import { FactoryOptimizationLedger } from '../../../../packages/factory-runtime/src/workflows/factory-optimizer/FactoryOptimizationLedger';
import { factoryOptimizePath } from '../../../../packages/factory-runtime/src/workflows/factory-optimizer/factoryOptimizePath';
import { factoryOptimizerRules } from '../../../../packages/factory-runtime/src/workflows/factory-optimizer/factoryOptimizerRules';
import { FactoryRunLog } from '../../../../packages/factory-runtime/src/workflows/factory-optimizer/FactoryRunLog';
import { validateFactorySpec } from '../../../../packages/factory-runtime/src/validators/factory-spec/FactorySpecValidator';
import type { FactorySpec } from '../../../../packages/factory-runtime/src/validators/factory-spec/FactorySpec.types';
import type { FactoryOptimizeReport } from './factoryOptimizeStatus.types';

/** Read a factory's design, runs and ledger and give each step its optimizer status. */
export async function readFactoryOptimizeStatus(
	root: string,
	factory: string
): Promise<FactoryOptimizeReport> {
	const spec = await readFactorySpec(root, factory);
	const runs = await new FactoryRunLog(root, factory).read();
	const ledger = await new FactoryOptimizationLedger(root, factory).read();
	const rows = spec.steps.map((step) => ({
		kind: step.kind,
		...(step.kind === 'ai' ? { model: step.ai.model, effort: step.ai.effort } : {}),
		...classifyFactoryStep(step, runs, ledger, factoryOptimizerRules)
	}));
	return {
		factory,
		runs: runs.length,
		tried: ledger.length,
		needsOptimization: rows.filter((row) => row.status === 'needs optimization').length,
		rows
	};
}

/** The validated `designs/factories/<Name>/factory.json`. */
export async function readFactorySpec(root: string, factory: string): Promise<FactorySpec> {
	const path = join(factoryOptimizePath(root, factory, '..'), 'factory.json');
	const text = await readFile(path, 'utf8').catch(() => {
		throw new FactoryOptimizerError(
			`No factory design at ${path}; draw one with harness design factory ${factory}.`
		);
	});
	const result = validateFactorySpec(JSON.parse(text) as Record<string, unknown>);
	if (!result.valid || !result.spec)
		throw new FactoryOptimizerError(`Invalid ${path}: ${result.errors.join('; ')}`);
	return result.spec;
}
