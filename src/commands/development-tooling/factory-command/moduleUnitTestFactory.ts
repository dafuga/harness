// @harness-uid u_svh6imt5kc
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { AST } from 'svelte/compiler';
import { z } from 'zod';
import { loadStepExport } from './factoryBuildCode';
import { scriptedFactoryDeps } from './factoryBuildDeps';
import { unwiredOutsideActions } from './factoryRunAdapterRegistry';
import type { FactoryCallFactoryRequest } from './factoryRun.types';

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

const componentPath = z
	.string()
	.regex(/^(?:packages\/[\w-]+\/)?src\/(?:[\w+()[\]-]+\/)*[\w+.-]+\.svelte$/);
const preparedRow = z.object({
	part: z.string().min(1),
	path: componentPath,
	target: componentPath,
	planSha256: z.string().regex(/^[a-f0-9]{64}$/),
	componentName: z.string().min(1),
	content: z.string(),
	sharedDependencies: z.array(z.string())
});
const uiFile = z.object({ path: z.string(), content: z.string().min(1) }).strict();
const uiBundle = z.object({ files: z.array(uiFile).min(1) }).strict();

function partPaths(inputs: Record<string, unknown>) {
	const prepared = z.array(preparedRow).min(1).parse(inputs['prepared-targets']);
	const judgeRow = preparedRow.extend({ status: z.literal('pending-review') });
	const judge = z.array(judgeRow).parse(inputs['judge-rows']);
	const planSha256 = prepared[0].planSha256;
	if (inputs.planSha256 !== undefined && inputs.planSha256 !== planSha256)
		throw Error('Plan mismatch');
	const expected = prepared.map((row) => ({ ...row, status: 'pending-review' }));
	if (!isDeepStrictEqual(judge, expected)) throw Error('Judge rows do not match prepared targets');
	const paths = new Map<string, string>();
	for (const { part, path, target, planSha256: hash } of prepared) {
		if (target !== path || hash !== planSha256 || !part.trim() || paths.has(part))
			throw Error('Invalid prepared part');
		paths.set(part, path);
	}
	return { paths, planSha256 };
}

function refuse(reason: string): never {
	throw Object.assign(coded('MODULE_UNIT_TESTS_FAILED', reason), { reason });
}

function validate<T>(reason: string, read: () => T): T {
	try {
		return read();
	} catch {
		return refuse(reason);
	}
}

function checkMarkers(node: unknown, path: string, remaining: Map<string, string | null>) {
	if (!node || typeof node !== 'object') return;
	if (isRecord(node) && node.type === 'RegularElement')
		checkAttributes(node.attributes as AST.RegularElement['attributes'], path, remaining);
	for (const [key, child] of Object.entries(node)) {
		if (!['parent', 'metadata', 'expression', 'attributes', 'loc'].includes(key))
			checkMarkers(child, path, remaining);
	}
}

function checkAttributes(
	attributes: AST.RegularElement['attributes'],
	path: string,
	remaining: Map<string, string | null>
) {
	for (const attr of attributes) {
		if (attr.type !== 'Attribute' || attr.name !== 'data-part') continue;
		const value = attr.value;
		if (!Array.isArray(value) || value.length !== 1 || value[0].type !== 'Text')
			refuse('INVALID_MARKER');
		const literal = value[0].data;
		if (!remaining.has(literal)) refuse('INVALID_MARKER');
		const assigned = remaining.get(literal);
		if (assigned === null) refuse('DUPLICATE_MARKER');
		if (assigned !== path) refuse('WRONG_PLACEMENT');
		remaining.set(literal, null);
	}
}

// Compile in memory. Never import the generated JavaScript or resolve its dependencies.
async function checkUiModule(inputs: Record<string, unknown>) {
	const source = inputs['ui-part-code'];
	if (typeof source !== 'string' || Buffer.byteLength(source) > 2 * 1024 * 1024)
		refuse('INVALID_SHAPE');
	const { paths, planSha256 } = validate('INVALID_TARGETS', () => partPaths(inputs));
	const expected = new Set(paths.values());
	const remaining = new Map<string, string | null>(paths);
	const parsed: unknown = validate('INVALID_JSON', () => JSON.parse(source));
	const { files } = validate('INVALID_SHAPE', () => uiBundle.parse(parsed));
	for (const { path } of files) if (!expected.delete(path)) refuse('WRONG_PATH');
	if (expected.size) refuse('WRONG_PATH');
	const { compile } = await import('svelte/compiler');
	for (const { path, content } of files) {
		const result = validate('COMPILE_FAILED', () =>
			compile(content, { filename: path, generate: 'client', modernAst: true })
		);
		checkMarkers(result.ast.fragment, path, remaining);
	}
	if ([...remaining.values()].some(Boolean)) refuse('MISSING_MARKER');
	return {
		codeSha256: createHash('sha256').update(source).digest('hex'),
		planSha256,
		paths: [...new Set(paths.values())],
		parts: [...paths.keys()]
	};
}

/** Validate UI bundles in memory or exercise scripted adapters and AI edge replies. */
export async function runModuleUnitTestFactory(
	request: FactoryCallFactoryRequest,
	modes: Array<'mock' | 'live'>
): Promise<Record<string, unknown>> {
	if (request.inputs.moduleTestFailed === true) {
		throw coded('E_MODULE_TESTS_FAILED', `${request.factory} reported failing unit tests`);
	}
	const ui = Object.hasOwn(request.inputs, 'ui-part-code')
		? await checkUiModule(request.inputs)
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
