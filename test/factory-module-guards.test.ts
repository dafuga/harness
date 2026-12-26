import { describe, expect, it } from 'vitest';
import { unwiredOutsideActions } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { runModuleUnitTestFactory } from '../src/commands/development-tooling/factory-command/moduleUnitTestFactory';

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
