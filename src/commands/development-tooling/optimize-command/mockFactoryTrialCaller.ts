// @harness-uid u_wry7d647he
import type { FactoryStepMetrics } from '../../../../packages/factory-runtime/src';
import type { FactoryMockTrialFigure, FactoryTrialModelCaller } from './factoryOptimizePass.types';

/** Mock trial figures per rung, as a share of the step's recorded average (fixture, not measured). */
export const mockFactoryTrialFigures: Record<string, FactoryMockTrialFigure> = {
	'claude-sonnet-5-5 medium': { costRatio: 0.6, timeRatio: 0.8 },
	'claude-haiku-5-5 max': { costRatio: 0.3, timeRatio: 0.7 }
};

/** The mock trial model: no paid call; cost and time are the recorded average times the fixture. */
export function createMockTrialCaller(
	before: FactoryStepMetrics,
	figures: Record<string, FactoryMockTrialFigure> = mockFactoryTrialFigures
): FactoryTrialModelCaller {
	return async (request) => {
		const figure = figures[`${request.model} ${request.effort}`] ?? { costRatio: 1, timeRatio: 1 };
		return {
			model: request.model,
			costUsd: before.avgCostUsd * figure.costRatio,
			durationMs: before.avgDurationMs * figure.timeRatio,
			paid: false
		};
	};
}
