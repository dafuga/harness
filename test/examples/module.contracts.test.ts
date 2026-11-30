import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import * as contracts from '../../src/lib/contracts';

const EXPECTED_EXPORTS = [
	'ComponentManifestValidator',
	'ScenarioManifestValidator',
	'VerificationRecordValidator',
	'budgetFindingSchema',
	'captureSchema',
	'componentManifestSchema',
	'componentVersion',
	'componentVersionSchema',
	'contractItemSchema',
	'dependencyVias',
	'executionTargetSchema',
	'measurementSchema',
	'performanceBudgetSchema',
	'performanceMetrics',
	'performanceTolerance',
	'profileSchema',
	'runtimeKinds',
	'scenarioManifestSchema',
	'scenarioResultSchema',
	'unitDependencySchema',
	'unitIdPattern',
	'unitsConfigSchema',
	'verificationRecordSchema'
];

test('Re-exports the exact 23 runtime schemas, constants, validators, and helpers without side effects', () => {
	const actualExports = Object.keys(contracts).sort();
	expect(actualExports).toEqual(EXPECTED_EXPORTS);
	recordExampleCases(
		{
			unitId: 'module.contracts',
			symbol: 'contracts',
			state: 'reexports-all-runtime-schemas-constants-validators-and-helpers',
			evidence: 'examples-cases',
			file: 'reexports-all-runtime-schemas-constants-validators-and-helpers.json'
		},
		[
			{
				name: 'runtime export list matches all 23 contract entries',
				input: { module: 'src/lib/contracts.ts' },
				output: { count: actualExports.length, exports: actualExports }
			}
		]
	);
});

test('Re-exported constant arrays, tolerance number, and unitIdPattern match the underlying definitions', () => {
	const { dependencyVias, performanceMetrics, performanceTolerance, runtimeKinds, unitIdPattern } =
		contracts;
	expect(dependencyVias).toEqual([
		'import',
		'reexport',
		'dynamic-import',
		'require',
		'url',
		'style-import',
		'process',
		'http',
		'wasm',
		'contract'
	]);
	expect(performanceMetrics).toEqual([
		'latency-cold-ms',
		'latency-warm-ms',
		'latency-floor-ms',
		'throughput-ops',
		'memory-bytes'
	]);
	expect(performanceTolerance).toBe(0.05);
	expect(runtimeKinds).toEqual(['module', 'wasm', 'process', 'http']);
	const validUnitId = unitIdPattern.test('module.contracts');
	const invalidUnitId = unitIdPattern.test('Bad_Id');
	expect(validUnitId).toBe(true);
	expect(invalidUnitId).toBe(false);
	recordExampleCases(
		{
			unitId: 'module.contracts',
			symbol: 'contracts',
			state: 'exposes-exact-constants-and-unit-id-pattern',
			evidence: 'examples-cases',
			file: 'exposes-exact-constants-and-unit-id-pattern.json'
		},
		[
			{
				name: 're-exported constants and unitIdPattern match definitions',
				input: { validSample: 'module.contracts', invalidSample: 'Bad_Id' },
				output: {
					dependencyViasCount: dependencyVias.length,
					performanceMetricsCount: performanceMetrics.length,
					performanceTolerance,
					runtimeKinds,
					validUnitId,
					invalidUnitId
				}
			}
		]
	);
});

test('Re-exported validators, schemas, and componentVersion execute deterministically', () => {
	const {
		ComponentManifestValidator,
		ScenarioManifestValidator,
		VerificationRecordValidator,
		unitsConfigSchema,
		componentVersion
	} = contracts;
	const componentErrors = new ComponentManifestValidator().validate({}, 'test.json').errors;
	const scenarioErrors = new ScenarioManifestValidator().validate({}, 'test.json').errors;
	const recordErrors = new VerificationRecordValidator().validate({}).errors;
	const configParse = unitsConfigSchema.safeParse({});
	expect(componentErrors.length).toBeGreaterThan(0);
	expect(scenarioErrors.length).toBeGreaterThan(0);
	expect(recordErrors.length).toBeGreaterThan(0);
	expect(configParse.success).toBe(false);

	const ver = componentVersion(
		{ id: 'unit.a', owns: { source: ['a.ts'] }, contract: {}, runtime: {} } as never,
		new Map([['a.ts', { hash: 'h1' }]])
	);
	expect(ver.unit).toBe('unit.a');
	expect(ver.files).toEqual([{ path: 'a.ts', hash: 'h1' }]);
	const sha256Pattern = /^[0-9a-f]{64}$/;
	expect(ver.manifest).toMatch(sha256Pattern);
	expect(ver.source).toMatch(sha256Pattern);
	expect(ver.contract).toMatch(sha256Pattern);
	expect(ver.runtime).toMatch(sha256Pattern);

	recordExampleCases(
		{
			unitId: 'module.contracts',
			symbol: 'contracts',
			state: 'reexported-validators-schemas-and-component-version-work',
			evidence: 'examples-cases',
			file: 'reexported-validators-schemas-and-component-version-work.json'
		},
		[
			{
				name: 'validators reject empty inputs and componentVersion computes deterministic hashes',
				input: { unitId: 'unit.a', files: [{ path: 'a.ts', hash: 'h1' }] },
				output: {
					componentErrorCount: componentErrors.length,
					scenarioErrorCount: scenarioErrors.length,
					recordErrorCount: recordErrors.length,
					configParseSuccess: configParse.success,
					unit: ver.unit,
					files: ver.files
				}
			}
		]
	);
});
