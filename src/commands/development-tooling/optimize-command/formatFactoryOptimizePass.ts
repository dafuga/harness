import type { FactoryOptimizePassReport } from './factoryOptimizePass.types';

/** The printed result of one optimizer pass. */
export function formatFactoryOptimizePass(report: FactoryOptimizePassReport): string {
	return report.message;
}
