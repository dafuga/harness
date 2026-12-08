import type { FactoryModelRung } from './FactoryOptimization.types';

/**
 * The words naming one tried change, as ledger lessons write it: `<Factory> <step>: <from> -> <to>`.
 * @pure
 */
export function factoryChangeLabel(
	factory: string,
	stepId: string,
	from: FactoryModelRung,
	to: FactoryModelRung
): string {
	return '';
}
