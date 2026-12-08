// @harness-uid u_qccxjbpfam
import { FactoryJsonLines } from './FactoryJsonLines';
import type { FactoryOptimizationEntry } from './FactoryOptimization.types';
import { factoryOptimizePath } from './factoryOptimizePath';

/** The append-only `designs/factories/<Name>/optimize/ledger.jsonl`: every change tried, kept or reverted. */
export class FactoryOptimizationLedger extends FactoryJsonLines<FactoryOptimizationEntry> {
	constructor(root: string, factory: string) {
		super(factoryOptimizePath(root, factory, 'ledger.jsonl'));
	}
}
