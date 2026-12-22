import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { UnitJob } from '../checkUnitProtocol.types';

/** Module tests, whole-line factory tests, the engine's own step tests and the named checks. */
const lightTests = [
	/^packages\/hub\/test\/factories\//,
	/^packages\/factory-runtime\/test\/(factory-modules|module-[\w-]+)\.test\.ts$/,
	/^test\/factory-[\w-]+\.test\.ts$/,
	/^test\/(factory-module-line|factory-test-gate|shared-check-reads|shared-check-batch)\.test\.ts$/,
	/^test\/(hub-architecture|hub-factory-wiring|hub-factory-used|gate-types)\.test\.ts$/,
	/^packages\/reports\/test\/config\/shared-primitives\/app-style-tokens\.test\.ts$/
];
export const safetyList = 'scripts/shared-checks/TestFactory/safetySet.json';

export function safetySet(root = process.cwd()): string[] {
	return (JSON.parse(readFileSync(join(root, safetyList), 'utf8')) as { tests: string[] }).tests;
}

/**
 * @pure Whether the light gate runs this unit: every picture and factory step, and few test files.
 * Module example units are old tests and are left out.
 */
export function isLight(
	job: Pick<UnitJob, 'testFile' | 'shot' | 'factory'>,
	safety: ReadonlySet<string>
) {
	const { testFile } = job;
	if (!testFile) return !!(job.shot || job.factory);
	return safety.has(testFile) || lightTests.some((light) => light.test(testFile));
}

/** The units of a light gate. The batch check reports an empty safety set as no result. */
export function lightJobs(jobs: UnitJob[], safety = safetySet()): UnitJob[] {
	const listed = new Set(safety);
	return jobs.filter((job) => isLight(job, listed));
}
