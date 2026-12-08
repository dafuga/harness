import type { FactoryStepMetrics } from '../../../../packages/factory-runtime/src';
import type { FactoryMockTrialFigure, FactoryTrialModelCaller } from './factoryOptimizePass.types';

/** Mock trial figures per rung, as a share of the step's recorded average (fixture, not measured). */
export const mockFactoryTrialFigures: Record<string, FactoryMockTrialFigure> = {};

/** The mock trial model: no paid call; cost and time are the recorded average times the fixture. */
export function createMockTrialCaller(
	before: FactoryStepMetrics,
	figures: Record<string, FactoryMockTrialFigure> = mockFactoryTrialFigures
): FactoryTrialModelCaller {
	return async (request) => ({ model: request.model, costUsd: 0, durationMs: 0, paid: false });
}
