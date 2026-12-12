import { ExpectedCliError } from '../../../core/errors';
import { resolvePlanModelLadder } from './factoryPlanContracts';
import type { FactoryRunOptions } from './factoryRun.types';
import type { FactoryRunConfig } from './factoryRunRunner.types';

function liveLunaPlan(cfg: FactoryRunConfig, options: FactoryRunOptions) {
	const pin = cfg.modelLadder?.[0];
	return (
		!cfg.mock &&
		options.planPath === undefined &&
		options.stepsDir === undefined &&
		cfg.pinnedModel &&
		pin?.model === 'gpt-6-luna' &&
		pin.effort === 'medium'
	);
}

// Snapshot the operator decision before any step runs. Never read the shared input/output bag.
export function selectFactoryStep(
	name: string,
	flow: string,
	cfg: FactoryRunConfig,
	options: FactoryRunOptions
) {
	const review =
		process.env.HARNESS_UI_PLAN_TERRA_REVIEW === '1' &&
		name === 'UIPlanFactory' &&
		cfg.spec.name === name &&
		flow === 'plan-ui' &&
		liveLunaPlan(cfg, options);

	return (id: string) => {
		const step = cfg.spec.steps.find((s) => s.id === id);
		if (!step) throw new ExpectedCliError(`Flow ${flow} names unknown step ${id}.`);
		if (!review || id !== 'review-parts-sheet' || step.kind !== 'ai') return { step, config: cfg };

		// Both retry sources count toward attemptLimit. The single pin also prevents ladder fallback.
		return {
			step: { ...step, retries: { maxAttempts: 1 }, failurePolicy: 'stop' },
			config: { ...cfg, modelLadder: resolvePlanModelLadder({ model: 'gpt-6.1-terra:low' }) }
		};
	};
}
