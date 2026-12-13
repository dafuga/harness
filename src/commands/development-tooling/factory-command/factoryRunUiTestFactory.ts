import type { FactoryJsonRecord } from './factoryBuild.types';
import { runUiTestFactory } from './factoryRunUiModuleTests';

function coded(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

/**
 * Consume this run's runner-bound TestFactory invocation once. A direct host
 * call carries no symbol proof and stays unwired; the verifier rechecks the
 * target, modes, budget, source hashes and both child receipts.
 */
export async function runBoundUiTestFactory(
	root: string,
	request: FactoryJsonRecord,
	outDir?: string
) {
	if (!Object.getOwnPropertySymbols(request).length)
		throw coded('E_ACTION_NOT_WIRED', 'test-factory:invoke has no live adapter');
	return runUiTestFactory(root, request, outDir);
}
