import type { FactoryHostHandler } from '../factoryRun.types';
import { runUiBenchmark } from '../factoryRunUiBenchmark';
import { runUiModuleTests, runUiTestFactory } from '../factoryRunUiModuleTests';
import { runUiPartTester } from '../factoryRunUiPartTester';
import { updateUiRegistry } from '../factoryRunUiRegistry';
import { prepareUiTargets } from '../factoryRunUiTargets';

/** UIBuildFactory's own live outside actions. */
export const UI_BUILD_HANDLERS: Record<string, FactoryHostHandler> = {
	'target:prepare': (root, req) => prepareUiTargets(root, req),
	'module-tests:invoke': (root, req, outDir) => runUiModuleTests(root, req, outDir),
	'part-tester:run': (root, req, outDir) => runUiPartTester(root, req, outDir),
	'benchmark:run': (root, req, outDir) => runUiBenchmark(root, req, outDir),
	'registry:update': (root, req, outDir) => updateUiRegistry(root, req, outDir),
	'test-factory:invoke': (root, req, outDir) => runUiTestFactory(root, req, outDir)
};
