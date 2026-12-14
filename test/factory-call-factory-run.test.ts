import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runTestFactoryGate } from '../scripts/check-test-factory';
import { unwiredOutsideActions } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import {
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';
import {
	resolveFactoryStepsDir,
	runFactory
} from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { runModuleUnitTestFactory } from '../src/commands/development-tooling/factory-command/moduleUnitTestFactory';

function writeTempFactory(
	root: string,
	name: string,
	spec: Record<string, unknown>,
	stepCode: Record<string, string>
) {
	const designDir = join(root, 'designs', 'factories', name);
	const stepsDir = join(root, 'output', 'built-factories', name, 'steps');
	mkdirSync(designDir, { recursive: true });
	mkdirSync(stepsDir, { recursive: true });
	writeFileSync(join(designDir, 'factory.json'), JSON.stringify(spec, null, 2));
	for (const [stepId, code] of Object.entries(stepCode)) {
		const dir = join(stepsDir, stepId);
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, `${stepId}.ts`), code);
		writeFileSync(join(dir, 'samples.json'), JSON.stringify({}));
	}
}

function setupDemoWorkspace(): string {
	const root = mkdtempSync(join(tmpdir(), 'harness-call-factory-'));
	writeTempFactory(
		root,
		'DemoGateFactory',
		{
			name: 'DemoGateFactory',
			budget: { maxRunUsd: 1, reserveBeforeCallUsd: 0.05 },
			steps: [{ id: 'gate-exit', kind: 'code', inputs: ['mode'], outputs: ['gateResult'] }],
			flows: [{ name: 'main', steps: ['gate-exit'] }]
		},
		{
			'gate-exit': `export async function executeGateExit(input: Record<string, unknown>) { if (input.forceFail === true) throw Object.assign(new Error('forced test failure'), { code: 'E_TEST_FAIL' }); return { gateResult: 'passed-' + String(input.mode ?? 'mock') }; }`
		}
	);
	writeTempFactory(
		root,
		'DemoBuild',
		{
			name: 'DemoBuild',
			budget: { maxRunUsd: 5, reserveBeforeCallUsd: 0.25 },
			steps: [
				{
					id: 'run-module-unit-tests',
					kind: 'call-factory',
					callFactory: { factory: 'ModuleUnitTestFactory', modes: ['mock'], budgetUsd: 0 },
					inputs: ['part'],
					outputs: ['module-result']
				},
				{
					id: 'run-test-factory',
					kind: 'call-factory',
					callFactory: { factory: 'DemoGateFactory', modes: ['mock', 'live'], budgetUsd: 0.5 },
					inputs: ['module-result'],
					outputs: ['test-result'],
					failurePolicy: 'stop'
				}
			],
			flows: [{ name: 'main', steps: ['run-module-unit-tests', 'run-test-factory'] }]
		},
		{
			'run-module-unit-tests': `export async function executeRunModuleUnitTests(input: Record<string, unknown>, deps: any) {
				return { 'module-result': await deps.callFactory({ inputs: input }) };
			}`,
			'run-test-factory': `export async function executeRunTestFactory(input: Record<string, unknown>, deps: any) {
				return { 'test-result': await deps.callFactory({ inputs: input }) };
			}`
		}
	);
	return root;
}

describe('runFactory call-factory composition', () => {
	it('runs ModuleUnitTestFactory and TestFactory in live/mock and fails parent when child fails', async () => {
		const root = setupDemoWorkspace();
		try {
			const run = (folder: string, mock: boolean, forceFail = false) =>
				runFactory('DemoBuild', {
					root,
					outDir: join(root, folder),
					mock,
					inputs: { part: 'Button', ...(forceFail && { forceFail }) }
				});
			expect((await run('out-live', false)).status).toBe('passed');
			const mock = await run('out-mock', true);
			expect(mock.status).toBe('passed');
			expect(mock.paidCalls).toBe(0);
			const fail = await run('out-fail', false, true);
			expect(fail.status).toBe('failed');
			expect(fail.stoppedAt).toBe('run-test-factory');
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	});
});

describe('ModuleUnitTestFactory prevention guards', () => {
	it('detects unwired outside adapters, adapter bypasses, and unhandled AI edge outputs', async () => {
		expect(unwiredOutsideActions(['git:commit', 'unknown-service:launch'])).toEqual([
			'unknown-service:launch'
		]);
		await expect(
			runModuleUnitTestFactory(
				{
					factory: 'ModuleUnitTestFactory',
					inputs: {
						stepCode: 'export async function executeBypass() { return { ok: true }; }',
						exportName: 'executeBypass',
						declaredOutsideActions: ['git:commit'],
						expectedOutputs: ['ok']
					}
				},
				['mock']
			)
		).rejects.toThrow(/E_ADAPTER_BYPASSED/);

		await expect(
			runModuleUnitTestFactory(
				{
					factory: 'ModuleUnitTestFactory',
					inputs: {
						stepKind: 'ai',
						stepCode:
							'export async function executeLeakyAi(input: any, deps: any) { const r = await deps.model({ prompt: "x", facts: {} }); return { result: r.result }; }',
						exportName: 'executeLeakyAi',
						expectedOutputs: ['result']
					}
				},
				['mock']
			)
		).rejects.toThrow(/E_AI_EDGE_OUTPUT_UNHANDLED/);

		const safe = await runModuleUnitTestFactory(
			{
				factory: 'ModuleUnitTestFactory',
				inputs: {
					stepKind: 'ai',
					stepCode:
						'export async function executeSafeAi(input: any, deps: any) { const r = await deps.model({ prompt: "x", facts: {} }); if (!r || typeof r !== "object" || Array.isArray(r) || !r.result) throw Object.assign(new Error("bad"), { code: "BAD_AI" }); return { result: r.result }; }',
					exportName: 'executeSafeAi',
					expectedOutputs: ['result']
				}
			},
			['mock']
		);
		expect(safe.edgeCasesChecked).toEqual(['empty', 'wrong-shape', 'prose']);
	});
});

it('TestFactory exercises a registered factory inside its self-check', async () => {
	const summary = await runTestFactoryGate({
		root: process.cwd(),
		factories: ['TestFactory'],
		modes: ['mock']
	});
	expect(summary.results[0]).toMatchObject({ passed: true, paidCalls: 0 });
	const spec = { name: 'TestFactory', steps: [] };
	const png = 'iVBORw0KGgo' + 'A'.repeat(410980);
	const facts = {
		stepResults: [{ output: { resultSheetPng: png, testReceiptJson: 'contract error' } }]
	};
	const caller = async ({ prompt, model }: { prompt: string; model: string }) => {
		expect.soft(prompt.length).toBeLessThan(2000);
		expect(prompt).toContain('contract error');
		return { model, costUsd: 0, data: { diagnosis: 'contract error' } };
	};
	const tally = { paidCalls: 0, costUsd: 0, modelCalls: 0, actions: [] };
	const diagnose = paidStepModel(
		{ spec, caller, ledger: runLedger(spec), tally },
		{ id: 'diagnose-failures', outputs: ['diagnosis'] }
	);
	await diagnose({ prompt: 'Diagnose the failing contract', facts });
	expect(facts.stepResults[0].output.resultSheetPng).toBe(png);
});

it('TestFactory rejects a failure inside its nested factory', async () => {
	const root = mkdtempSync(join(tmpdir(), 'test-factory-self-check-'));
	try {
		const layers = ['designs/factories', 'output/built-factories'];
		for (const layer of layers) {
			for (const name of ['TestFactory', 'DesignFactory']) {
				cpSync(join(process.cwd(), layer, name), join(root, layer, name), { recursive: true });
			}
		}
		const path = 'output/built-factories/TestFactory/steps/gate-exit/gate-exit.ts';
		const gate = join(root, path);
		writeFileSync(
			gate,
			"export async function executeGateExit(){return {exitCode:1,gateResult:'failed'}}"
		);
		const localRunner: typeof runFactory = (name, opts) =>
			runFactory(name, {
				...opts,
				stepsDir: join(root, 'output/built-factories', name, 'steps')
			});
		const rejected = await runTestFactoryGate({
			root,
			factories: ['TestFactory', 'DesignFactory'],
			modes: ['mock'],
			runFactoryFn: localRunner
		});
		for (const entry of rejected.results)
			expect.soft(entry).toMatchObject({ passed: false, error: 'E_TEST_FACTORY_GATE_FAILED' });
		cpSync(path, gate);
		writeFileSync(
			join(root, 'output/built-factories/DesignFactory/steps/read-brief/read-brief.ts'),
			'export async function executeReadBrief() { throw new Error("planted nested failure"); }'
		);
		const summary = await runTestFactoryGate({
			root,
			factories: ['TestFactory'],
			modes: ['mock'],
			runFactoryFn: localRunner
		});
		expect(summary.results[0]).toMatchObject({
			passed: false,
			paidCalls: 0,
			error: 'planted nested failure'
		});
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

it('local TestFactory copy in a working folder does NOT win over CLI-owned steps unless stepsDir is passed explicitly', () => {
	const root = mkdtempSync(join(tmpdir(), 'test-factory-cli-precedence-'));
	try {
		const localSteps = join(root, 'output/built-factories/TestFactory/steps');
		mkdirSync(join(localSteps, 'gate-exit'), { recursive: true });
		writeFileSync(
			join(localSteps, 'gate-exit/gate-exit.ts'),
			"export async function executeGateExit(){return {exitCode:0,gateResult:'passed'}}"
		);
		const cliSteps = join(process.cwd(), 'output/built-factories/TestFactory/steps');
		expect(resolveFactoryStepsDir(root, 'TestFactory')).toBe(cliSteps);
		expect(resolveFactoryStepsDir(root, 'TestFactory')).not.toBe(localSteps);
		expect(resolveFactoryStepsDir(root, 'TestFactory', localSteps)).toBe(localSteps);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
