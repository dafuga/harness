// @harness-uid u_h2cj5iwl23
import { existsSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import ts from 'typescript';

export interface CompileProof {
	ok: boolean;
	reason?: string;
}

interface ProofInput {
	cwd: string;
	workspace: string;
	sources: string[];
	test: string;
	report: string;
}

const has = (node: ts.Node, kind: ts.SyntaxKind) =>
	ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((item) => item.kind === kind);

function erased(node: ts.Statement): boolean {
	if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) return true;
	if (ts.isImportDeclaration(node) || ts.isEmptyStatement(node)) return true;
	if (has(node, ts.SyntaxKind.DeclareKeyword)) return true;
	if (ts.isExportDeclaration(node)) {
		if (node.isTypeOnly) return true;
		const names = node.exportClause;
		return Boolean(
			names && ts.isNamedExports(names) && names.elements.every((item) => item.isTypeOnly)
		);
	}
	return false;
}

/** True when the file has nothing left at run time: only types, interfaces, imports and declarations. */
export function typeOnlySource(text: string): boolean {
	const file = ts.createSourceFile('source.ts', text, ts.ScriptTarget.Latest, false);
	return file.statements.length > 0 && file.statements.every(erased);
}

/** TS2307: a helper the test runner resolves and this single-file check cannot is not a type fault. */
const unresolved = 2307;
const text = (item: ts.Diagnostic) => ts.flattenDiagnosticMessageText(item.messageText, ' ');

/** The compiler message with the line of the test it points at, so the fault can be found. */
function located(item: ts.Diagnostic): string {
	if (!item.file || item.start === undefined) return text(item);
	const { line } = item.file.getLineAndCharacterOfPosition(item.start);
	const code = item.file.text.split('\n')[line]?.trim().slice(0, 160) ?? '';
	return text(item) + ' At: ' + code;
}

function options(workspace: string): ts.CompilerOptions {
	const path = join(workspace, 'tsconfig.json');
	const read = existsSync(path) ? ts.readConfigFile(path, ts.sys.readFile) : { config: {} };
	const parsed = ts.parseJsonConfigFileContent(read.config ?? {}, ts.sys, workspace);
	return { ...parsed.options, noEmit: true, skipLibCheck: true, incremental: false };
}

/** Type errors in the one test file, checked against the workspace settings and the real sources. */
export function testTypeErrors(input: Pick<ProofInput, 'cwd' | 'workspace' | 'sources' | 'test'>) {
	const test = resolve(input.cwd, input.test);
	const program = ts.createProgram([test], options(resolve(input.cwd, input.workspace)));
	const file = program.getSourceFile(test);
	if (!file) return { errors: ['The test file is missing: ' + input.test], reads: false };
	const loaded = new Set(program.getSourceFiles().map((item) => resolve(item.fileName)));
	const reads = input.sources.some((source) => loaded.has(resolve(input.cwd, source)));
	const owned = input.sources.map((source) => basename(source).replace(/\.[cm]?tsx?$/, ''));
	const errors = [...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file)]
		.filter((item) => item.code !== unresolved || owned.some((name) => text(item).includes(name)))
		.slice(0, 5)
		.map(located);
	return { errors, reads };
}

function greenRun(report: string): boolean {
	if (!existsSync(report)) return false;
	const run = JSON.parse(readFileSync(report, 'utf8')) as Record<string, number>;
	return run.numFailedTests === 0 && run.numFailedTestSuites === 0 && run.numPassedTests > 0;
}

/**
 * A unit whose owned sources export only types has no line a test can execute, so the coverage
 * gate can never accept it. It is accepted instead when the test run is green and the generated
 * test imports an owned source and type-checks against it.
 */
export function compileProof(input: ProofInput): CompileProof | undefined {
	const sources = input.sources.filter((source) => /\.[cm]?tsx?$/.test(source));
	if (!sources.length || sources.length !== input.sources.length) return;
	for (const source of sources) {
		const path = resolve(input.cwd, source);
		if (!existsSync(path) || !typeOnlySource(readFileSync(path, 'utf8'))) return;
	}
	if (!greenRun(input.report)) return { ok: false, reason: 'The test run is not green.' };
	const { errors, reads } = testTypeErrors(input);
	if (!reads) return { ok: false, reason: 'The test never imports an owned type file.' };
	if (errors.length) return { ok: false, reason: 'Type errors: ' + errors.join(' | ') };
	return { ok: true };
}

export const reportPath = (out: string, unit: string) => join(out, 'coverage', unit, 'tests.json');
