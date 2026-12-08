import type {
	FactoryOptimizePassOptions,
	FactoryOptimizePassReport
} from './factoryOptimizePass.types';

/** One `harness optimize factory <Name> --pass`: pick a step, trial it, judge, record (mock only in v1). */
export async function runFactoryOptimizePass(
	factory: string,
	options: FactoryOptimizePassOptions
): Promise<FactoryOptimizePassReport> {
	return { factory, mode: 'mock', message: '', trials: [], paidCalls: 0 };
}
