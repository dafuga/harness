// @harness-uid u_i332jtxu7l
import { FactoryJsonLines } from './FactoryJsonLines';
import type { FactoryRunSummary } from './FactoryRunSummary.types';
import { factoryOptimizePath } from './factoryOptimizePath';

/** The append-only `designs/factories/<Name>/optimize/runs.jsonl` log of a factory's runs. */
export class FactoryRunLog extends FactoryJsonLines<FactoryRunSummary> {
	constructor(root: string, factory: string) {
		super(factoryOptimizePath(root, factory, 'runs.jsonl'));
	}
}
