// @harness-uid u_tfibx3vcet
import { join } from 'node:path';
import { FactoryOptimizerError } from './FactoryOptimizerError';

const FACTORY_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

/**
 * The path of one optimizer file in `designs/factories/<Name>/optimize/`; refuses names that could leave that folder.
 * @pure
 */
export function factoryOptimizePath(root: string, factory: string, file: string): string {
	if (!FACTORY_NAME.test(factory))
		throw new FactoryOptimizerError(`Invalid factory name: ${factory}`);
	return join(root, 'designs', 'factories', factory, 'optimize', file);
}
