import { describe, expect, it } from 'bun:test';
import { z } from 'zod';
import {
	FactoryLineRunner,
	factorySpecSchema,
	renderFactoryDiagram,
	validateFactorySpec,
	type FactorySpec
} from '../src';

function buildSpecWithCallFactory(overrides?: { budgetUsd?: number }): FactorySpec {
	return {
		schemaVersion: 1,
		name: 'BuildLineWithSubFactory',
		summary: 'Builds modules and calls TestFactory at the end.',
		context: {
			app: 'harness',
			environment: 'mock',
			actsFor: 'builder',
			readableData: ['plan']
		},
		budget: { maxRunUsd: 5, reserveBeforeCallUsd: 0.25, onCap: 'stop' },
		permissions: [{ action: 'git:commit', scope: 'repo', limits: { maxPerRun: 2 } }],
		steps: [
			{
				id: 'build-part',
				summary: 'Build one module.',
				kind: 'code',
				inputs: ['plan'],
				outputs: ['part-code'],
				placement: 'server',
				mock: { mode: 'fixture' }
			},
			{
				id: 'run-module-tests',
				summary: 'Run the module unit tests through its factory contract.',
				kind: 'call-factory',
				callFactory: {
					factory: 'ModuleUnitTestFactory',
					modes: ['mock'],
					budgetUsd: 0,
					inputMap: { code: 'part-code' }
				},
				inputs: ['part-code'],
				outputs: ['module-test-result'],
				after: ['build-part'],
				placement: 'server',
				fixLoop: { maxRounds: 2, exitCheck: 'module-tests-pass' },
				mock: { mode: 'local-fake' }
			},
			{
				id: 'run-test-factory',
				summary: 'Call TestFactory in mock and live AI mode.',
				kind: 'call-factory',
				callFactory: {
					factory: 'TestFactory',
					modes: ['mock', 'live'],
					budgetUsd: overrides?.budgetUsd ?? 0.5,
					timeoutMs: 60000,
					inputMap: { target: 'part-code' }
				},
				inputs: ['part-code', 'module-test-result'],
				outputs: ['test-receipt'],
				after: ['run-module-tests'],
				placement: 'server',
				failurePolicy: 'stop',
				mock: { mode: 'local-fake' }
			}
		],
		interface: {
			inputs: [{ name: 'plan', type: 'string', description: 'Build plan.' }],
			outputs: [{ name: 'test-receipt', type: 'object', description: 'TestFactory receipt.' }],
			errors: [{ code: 'TEST_FACTORY_FAILED', when: 'TestFactory fails.' }]
		},
		states: {
			initial: 'idle',
			terminal: ['done'],
			nodes: [
				{ id: 'idle', description: 'Waiting.' },
				{ id: 'done', description: 'Built and tested.' }
			],
			transitions: [{ from: 'idle', to: 'done', on: 'run-test-factory' }]
		},
		flows: [
			{
				name: 'main',
				steps: ['build-part', 'run-module-tests', 'run-test-factory'],
				description: 'Build, module unit test, then TestFactory.'
			}
		],
		failures: [{ action: 'git:commit', failure: 'commit failed', handling: 'stop' }],
		data: [{ name: 'receipt', owner: 'builder', fields: ['status'], persistence: 'memory' }]
	};
}

describe('typed call-factory step', () => {
	it('validates call-factory steps and converts factorySpecSchema to JSON schema', () => {
		const spec = buildSpecWithCallFactory();
		const result = validateFactorySpec(spec);
		expect(result.valid).toBe(true);
		expect(result.issues).toEqual([]);
		const jsonSchema = z.toJSONSchema(factorySpecSchema);
		expect(jsonSchema).toBeDefined();
	});

	it('rejects callFactory.budgetUsd above budget.maxRunUsd', () => {
		const spec = buildSpecWithCallFactory({ budgetUsd: 10 });
		const result = validateFactorySpec(spec);
		expect(result.valid).toBe(false);
		expect(result.issues.some((i) => i.rule === 'call-factory-budget')).toBe(true);
	});

	it('renders call-factory steps as subroutine boxes in Mermaid diagram', () => {
		const diagram = renderFactoryDiagram(buildSpecWithCallFactory());
		expect(diagram).toContain(
			'run_module_tests[["run-module-tests (factory: ModuleUnitTestFactory) · server"]]'
		);
		expect(diagram).toContain(
			'run_test_factory[["run-test-factory (factory: TestFactory) · server"]]'
		);
	});

	it('executes call-factory steps via callFactory handler, supports fixLoop rework, and meters spend', async () => {
		const spec = buildSpecWithCallFactory();
		const calls: Array<{ factory: string; modes?: string[]; inputs: Record<string, unknown> }> = [];
		let moduleAttempts = 0;

		const runner = new FactoryLineRunner({
			spec,
			steps: {
				'build-part': async () => ({ output: { 'part-code': 'src/mod.ts' } })
			},
			checks: {
				'module-tests-pass': (output) =>
					output['module-test-result'] === 'passed' ? true : 'unit test failed; rework module'
			},
			callFactory: async (req) => {
				calls.push({ factory: req.factory, modes: req.modes, inputs: req.inputs });
				if (req.factory === 'ModuleUnitTestFactory') {
					moduleAttempts += 1;
					return {
						output: { 'module-test-result': moduleAttempts === 1 ? 'failed' : 'passed' },
						costUsd: 0
					};
				}
				return {
					output: { 'test-receipt': { ok: true, target: req.inputs.target } },
					costUsd: 0.12
				};
			}
		});

		const result = await runner.start({ runId: 'run-1', inputs: { plan: 'p1' } }).result;
		expect(result.status).toBe('passed');
		expect(result.spentUsd).toBeCloseTo(0.12, 5);
		expect(calls).toHaveLength(3);
		expect(calls[0]).toEqual({
			factory: 'ModuleUnitTestFactory',
			modes: ['mock'],
			inputs: { 'part-code': 'src/mod.ts', code: 'src/mod.ts' }
		});
		expect(calls[2]).toEqual({
			factory: 'TestFactory',
			modes: ['mock', 'live'],
			inputs: {
				'part-code': 'src/mod.ts',
				'module-test-result': 'passed',
				target: 'src/mod.ts'
			}
		});
	});

	it('fails the parent build line when TestFactory fails', async () => {
		const spec = buildSpecWithCallFactory();
		const runner = new FactoryLineRunner({
			spec,
			steps: {
				'build-part': async () => ({ output: { 'part-code': 'src/mod.ts' } })
			},
			checks: { 'module-tests-pass': () => true },
			callFactory: async (req) => {
				if (req.factory === 'TestFactory') throw new Error('TestFactory failed: seam mismatch');
				return { output: { 'module-test-result': 'passed' }, costUsd: 0 };
			}
		});

		const result = await runner.start({ runId: 'run-fail', inputs: { plan: 'p1' } }).result;
		expect(result.status).toBe('failed');
		expect(result.error).toContain('TestFactory failed');
	});
});
