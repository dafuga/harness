// @harness-uid u_svh6imt5kc
import { loadStepExport } from './factoryBuildCode';
import { scriptedFactoryDeps } from './factoryBuildDeps';
import { unwiredOutsideActions } from './factoryRunAdapterRegistry';
import type { FactoryCallFactoryRequest } from './factoryRun.types';
import { checkUiModule } from './moduleUnitTestUiCheck';

function coded(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

export const AI_EDGE_OUTPUT_CASES: ReadonlyArray<{ name: string; reply: unknown }> = [
	{ name: 'empty', reply: {} },
	{ name: 'wrong-shape', reply: ['unexpected-array'] },
	{ name: 'prose', reply: 'Here is plain prose instead of structured JSON.' }
];

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function checkAdapterUsage(
	fn: (input: Record<string, unknown>, deps?: Record<string, unknown>) => Promise<unknown>,
	inputs: Record<string, unknown>,
	declaredActions: string[],
	outputs: string[]
): Promise<void> {
	const unwired = unwiredOutsideActions(declaredActions);
	if (unwired.length > 0) {
		throw coded('E_MISSING_ADAPTER', `missing adapter ${unwired.join(', ')}`);
	}
	const families = [
		...new Set(declaredActions.map((a) => a.split(':')[0]).filter((f) => f && f !== 'model-call'))
	];
	if (families.length === 0) return;
	const { deps, record } = scriptedFactoryDeps({ fields: outputs, families });
	await fn(inputs, deps);
	if (record.actionsCalled.length === 0) {
		throw coded(
			'E_ADAPTER_BYPASSED',
			`Module bypassed registered fake adapters for [${declaredActions.join(', ')}]`
		);
	}
}

async function checkAiEdgeOutputs(
	fn: (input: Record<string, unknown>, deps?: Record<string, unknown>) => Promise<unknown>,
	inputs: Record<string, unknown>,
	outputs: string[]
): Promise<string[]> {
	const covered: string[] = [];
	for (const edge of AI_EDGE_OUTPUT_CASES) {
		const { deps } = scriptedFactoryDeps({
			fields: outputs,
			model: { reply: edge.reply }
		});
		try {
			const res = await fn(inputs, deps);
			if (!isRecord(res) || outputs.some((field) => res[field] === undefined)) {
				throw coded(
					'E_AI_EDGE_OUTPUT_UNHANDLED',
					`AI step returned missing/undefined outputs on ${edge.name} model reply`
				);
			}
		} catch (error) {
			if ((error as { code?: string } | null)?.code === 'E_AI_EDGE_OUTPUT_UNHANDLED') throw error;
		}
		covered.push(edge.name);
	}
	return covered;
}

function asStringArray(value: unknown): string[] {
	return Array.isArray(value) ? value.map(String) : [];
}

async function runLoadedModuleChecks(inputs: Record<string, unknown>): Promise<string[]> {
	const code = typeof inputs.stepCode === 'string' ? inputs.stepCode : '';
	const exportName = typeof inputs.exportName === 'string' ? inputs.exportName : '';
	if (!code || !exportName) return [];
	const loaded = await loadStepExport(code, exportName);
	if (typeof loaded === 'string') throw coded('E_MODULE_LOAD_FAILED', loaded);
	const declared = asStringArray(inputs.declaredOutsideActions);
	const outputs = asStringArray(inputs.expectedOutputs);
	const sampleInput = isRecord(inputs.sampleInput) ? inputs.sampleInput : inputs;
	if (declared.length > 0) await checkAdapterUsage(loaded, sampleInput, declared, outputs);
	return inputs.stepKind === 'ai' ? checkAiEdgeOutputs(loaded, sampleInput, outputs) : [];
}

/**
 * Executes ModuleUnitTestFactory mock unit tests for a built module:
 * (1) verifies declared outside actions go through registered fake adapters (no bypass/simulation);
 * (2) for AI steps, exercises edge outputs (empty, wrong-shape, prose instead of JSON).
 */
export async function runModuleUnitTestFactory(
	request: FactoryCallFactoryRequest,
	modes: Array<'mock' | 'live'>,
	root?: string
): Promise<Record<string, unknown>> {
	if (request.inputs.moduleTestFailed === true) {
		throw coded('E_MODULE_TESTS_FAILED', `${request.factory} reported failing unit tests`);
	}
	const ui = Object.hasOwn(request.inputs, 'ui-part-code')
		? await checkUiModule(request.inputs, root)
		: undefined;
	const edgeCasesChecked = ui ? [] : await runLoadedModuleChecks(request.inputs);
	return {
		status: 'passed',
		factory: request.factory,
		passed: true,
		modes,
		edgeCasesChecked,
		...ui,
		costUsd: 0,
		paidCalls: 0
	};
}
