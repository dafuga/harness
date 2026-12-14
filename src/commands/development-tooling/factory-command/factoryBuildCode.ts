// @harness-uid u_kw7hf3onif
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import type { FactoryBuildModelCaller, FactoryStepFn as StepFn } from './factoryBuild.types';
import { aiPartTools, factoryStepExportName, isAiPart } from './factoryBuildJudge';
import type { FactoryPlannedPart } from './factoryPlan.types';

const AI_DEPS =
	'deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }';

const stepOptions: ts.CompilerOptions = {
	module: ts.ModuleKind.ESNext,
	target: ts.ScriptTarget.ES2022,
	strict: true,
	skipLibCheck: true,
	types: [],
	lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
	noResolve: true
};

// Reuse standard libraries across judge rows. A new source file is supplied for each candidate.
let previousProgram: ts.Program | undefined;

export function compileStepCode(
	code: string
): { ok: true; js: string } | { ok: false; error: string } {
	const name = 'factory-step.ts';
	const source = ts.createSourceFile(name, code, ts.ScriptTarget.ES2022, true);
	const host = ts.createCompilerHost(stepOptions);
	const load = host.getSourceFile;
	host.getSourceFile = (file, ...args) => (file === name ? source : load(file, ...args));
	const program = ts.createProgram([name], stepOptions, host, previousProgram);
	previousProgram = program;
	const first =
		program.getSyntacticDiagnostics(source)[0] ?? program.getSemanticDiagnostics(source)[0];
	if (first) {
		const line = source.getLineAndCharacterOfPosition(first.start ?? 0).line + 1;
		const message = ts.flattenDiagnosticMessageText(first.messageText, '\n');
		return { ok: false, error: `Line ${line} TS${first.code}: ${message}` };
	}
	return { ok: true, js: ts.transpileModule(code, { compilerOptions: stepOptions }).outputText };
}

const PROVIDER_PATTERNS = [
	/api\.anthropic\.com/i,
	/api\.openai\.com/i,
	/generativelanguage\.googleapis\.com/i,
	/process\.env\.[A-Z_]*API_KEY/,
	/@anthropic-ai\/sdk|from ['"]openai['"]/
];

/** Static check: built parts reach models only through deps.model, never a provider directly. */
export function directProviderCall(code: string): string | undefined {
	const hit = PROVIDER_PATTERNS.map((pattern) => code.match(pattern)?.[0]).find(Boolean);
	return hit ? `direct-provider-call: ${hit}; use deps.model (structuredDesignCall)` : undefined;
}

const HOST_PATTERNS = [
	/\bnode:[a-z_/]+/,
	/\bchild_process\b/,
	/\bgetBuiltinModule\b/,
	/\brequire\s*\(/,
	/\bimport\s*\(/,
	/^\s*import\s[^\n]*/m,
	/\bprocess\s*[.[]/,
	/\bglobalThis\b/,
	/\b(?:Bun|Deno)\s*\./,
	/\beval\s*\(/,
	/\bFunction\s*\(/
];

/** Static check: built parts reach git, files, tracker and renders only through deps, never the host. */
export function hostAccess(code: string): string | undefined {
	const hit = HOST_PATTERNS.map((pattern) => code.match(pattern)?.[0]).find(Boolean);
	return hit ? `host-access: ${hit.trim()}; use the outside actions on deps` : undefined;
}

/** Refuse a missing input with the part's first declared error. */
function inputCheck(part: FactoryPlannedPart): string[] {
	const code = JSON.stringify(part.contract.errors[0] ?? 'BAD_INPUT');
	if (part.contract.inputs.length === 0) {
		return [
			`\tif (Object.keys(input).length > 0) throw Object.assign(new Error('unexpected input'), { code: ${code} });`
		];
	}
	return [
		`\tfor (const name of ${JSON.stringify(part.contract.inputs)}) {`,
		`\t\tif (input[name] === undefined) throw Object.assign(new Error(\`missing input \${name}\`), { code: ${code} });`,
		'\t}'
	];
}

const MOCK_DEPS =
	'deps?: { mockStep?: (id: string, input: Record<string, unknown>) => Promise<Record<string, unknown>> }';

function codePartModule(part: FactoryPlannedPart): string[] {
	const outputs = part.contract.outputs.map((field) => `\t\t${JSON.stringify(field)}: '${field}',`);
	return [
		`export async function ${factoryStepExportName(part)}(input: Record<string, unknown>, ${MOCK_DEPS}): Promise<Record<string, unknown>> {`,
		...inputCheck(part),
		`\tif (deps?.mockStep) return deps.mockStep(${JSON.stringify(part.stepId)}, input);`,
		'\treturn {',
		...outputs,
		'\t};',
		'}'
	];
}

function aiPartModule(part: FactoryPlannedPart): string[] {
	const outputs = part.contract.outputs.map(
		(field) => `\t\t${JSON.stringify(field)}: reply[${JSON.stringify(field)}],`
	);
	return [
		`export async function ${factoryStepExportName(part)}(input: Record<string, unknown>, ${AI_DEPS}): Promise<Record<string, unknown>> {`,
		...inputCheck(part),
		'\tconst facts: Record<string, unknown> = {};',
		`\tfor (const tool of ${JSON.stringify(aiPartTools(part))}) facts[tool] = await deps.tools[tool]({ ...input });`,
		`\tconst reply = await deps.model({ prompt: ${JSON.stringify(part.contract.responsibility)}, facts });`,
		'\treturn {',
		...outputs,
		'\t};',
		'}'
	];
}

/** The right module for a part: what the --mock fake model replies with (no paid call). */
export function mockStepCode(part: FactoryPlannedPart): string {
	const body = isAiPart(part) ? aiPartModule(part) : codePartModule(part);
	return [
		`// ${part.unitId} (${part.unitKind}): ${part.contract.responsibility}`,
		...body,
		''
	].join('\n');
}

/** Samples the --mock fake model writes: no inputs for failure rows, placeholders for the rest. */
export function mockStepSamples(part: FactoryPlannedPart): Record<string, Record<string, unknown>> {
	const placeholders = Object.fromEntries(part.contract.inputs.map((n) => [n, `${n}-sample`]));
	const failureSample = part.contract.inputs.length === 0 ? { __unexpected: true } : {};
	return Object.fromEntries(
		part.judgeRows.map((row) => [
			row.id,
			row.lane === 'failure' || row.scenario === 'failure' ? failureSample : placeholders
		])
	);
}

/** Fake model for --mock: answers through the live caller path with each part's right code, at no cost. */
export function createMockBuildCaller(parts: FactoryPlannedPart[]): FactoryBuildModelCaller {
	return async (request) => {
		const part = parts.find((candidate) => candidate.unitId === request.unitId);
		if (!part) throw new Error(`mock model has no part ${request.unitId}`);
		return {
			model: request.model,
			costUsd: 0,
			data: { code: mockStepCode(part), samples: mockStepSamples(part) }
		};
	};
}

/** Compile the written code and import its `execute<Name>` export from a private temp folder; a string is the refusal. */
export async function loadStepExport(code: string, exportName: string): Promise<StepFn | string> {
	// New and resumed build candidates have already passed compileStepCode.
	// Runtime replay also accepts historical JavaScript steps and judge fixtures.
	const compiled = ts.transpileModule(code, {
		compilerOptions: stepOptions,
		reportDiagnostics: true
	});
	const error = compiled.diagnostics?.[0];
	if (error) return `does-not-compile: ${ts.flattenDiagnosticMessageText(error.messageText, '\n')}`;
	const dir = mkdtempSync(join(tmpdir(), 'factory-judge-'));
	try {
		const file = join(dir, 'step.mjs');
		writeFileSync(file, compiled.outputText);
		const mod = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Record<
			string,
			unknown
		>;
		const fn = mod[exportName];
		return typeof fn === 'function' ? (fn as StepFn) : `missing export ${exportName}`;
	} catch (error) {
		return `does-not-load: ${error instanceof Error ? error.message : String(error)}`;
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}
