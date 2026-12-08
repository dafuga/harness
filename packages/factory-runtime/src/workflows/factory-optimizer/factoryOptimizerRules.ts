// @harness-uid u_3zdify4syo
import type { FactoryOptimizerRules } from './FactoryOptimization.types';

/**
 * The optimizer's rules (map #1463, "Settle the optimizer's rules" #1464): every AI step starts on
 * Sonnet 5.5 and walks down one rung per attempt (Haiku only at max effort, Daniel 6 Dec); a change is kept only when every judge row passes on
 * all trial runs and cost or time drops by at least `minSaving`.
 */
export const factoryOptimizerRules: FactoryOptimizerRules = {
	trialRuns: 3,
	minSaving: 0.1,
	runsBeforeOptimizing: 3,
	recentRuns: 10,
	ladder: [
		{ model: 'claude-sonnet-5-5', effort: 'high' },
		{ model: 'claude-sonnet-5-5', effort: 'medium' },
		{ model: 'claude-haiku-5-5', effort: 'max' }
	]
};
