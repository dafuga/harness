// @harness-uid u_h2cj5iwl23
import ts from 'typescript';
import type { CaseEvidence } from './assertionOperands';

/** One locked row of the generated contract test, as the skeleton records it. */
export interface StepCase {
	name: string;
	comment: string;
	browser: boolean;
	/** A Node row moved to the browser: it mounts and reads, a user action is not required. */
	renderOnly?: boolean;
	evidence: CaseEvidence | null;
}

export interface StepSkeleton {
	headers: string[];
	imports: string[];
	cases: StepCase[];
}

export interface StepDraft {
	imports: string[];
	setup: string;
	bodies: Map<string, string>;
}

const placeholder = "throw new Error('Implement this locked assertion.');";

/** Read the locked headers, trusted imports and named rows from the machine-written skeleton. */
export function readSkeleton(source: string, evidence: (CaseEvidence | null)[]): StepSkeleton {
	const lines = source.split('\n');
	const headers = lines.slice(0, 2);
	const imports = lines.filter((line) => line.startsWith('import '));
	const cases: StepCase[] = [];
	lines.forEach((line, index) => {
		const name = /^test\(("(?:[^"\\]|\\.)*"), /.exec(line)?.[1];
		if (!name) return;
		cases.push({
			name: JSON.parse(name) as string,
			comment: lines[index - 1]?.startsWith('// ') ? lines[index - 1] : '',
			browser: line.includes('browserCase('),
			renderOnly: line.includes('renderOnly: true') || undefined,
			evidence: evidence[cases.length] ?? null
		});
	});
	if (!cases.length) throw new Error('The contract skeleton names no locked test.');
	return { headers, imports, cases };
}

/** Render the whole file, or one row alone when `only` names it. Unwritten rows keep the failing placeholder. */
export function renderStepFile(skeleton: StepSkeleton, draft: StepDraft, only?: string): string {
	const tests = skeleton.cases
		.filter((row) => !only || row.name === only)
		.map((row) => renderCase(row, draft.bodies.get(row.name)));
	return [
		...skeleton.headers,
		...mergeImports([...skeleton.imports, ...draft.imports]),
		...(draft.setup.trim() ? ['', draft.setup.trim(), ''] : []),
		...tests,
		''
	].join('\n');
}

/** A file that only loads the imports and the shared setup, so the setup step has its own check. */
export function renderSetupProbe(skeleton: StepSkeleton, draft: StepDraft): string {
	return [
		...mergeImports([...skeleton.imports, ...draft.imports]),
		'',
		draft.setup.trim(),
		'',
		"test('step setup loads', () => { expect(typeof test).toBe('function'); });",
		''
	].join('\n');
}

function renderCase(row: StepCase, body?: string): string {
	const inner = '{\n' + (body?.trim() || placeholder) + '\n}';
	const call = row.browser
		? `() => browserCase(async ({ page, mount }) => ${inner}${row.renderOnly ? ', { renderOnly: true }' : ''}), 40_000);`
		: `async () => ${inner});`;
	return (row.comment ? row.comment + '\n' : '') + `test(${JSON.stringify(row.name)}, ${call}`;
}

type Binding = { defaultName?: string; namespace?: string; names: Set<string>; bare: boolean };

/** Merge import statements by module so a step can add names without redeclaring an identifier. */
export function mergeImports(statements: string[]): string[] {
	const modules = new Map<string, Binding>();
	for (const statement of statements) {
		const node = importNode(statement);
		const key = (node.importClause?.isTypeOnly ? 'type ' : '') + specifier(node);
		const binding = modules.get(key) ?? { names: new Set<string>(), bare: false };
		const clause = node.importClause;
		if (!clause) binding.bare = true;
		if (clause?.name) binding.defaultName = clause.name.text;
		const named = clause?.namedBindings;
		if (named && ts.isNamespaceImport(named)) binding.namespace = named.name.text;
		if (named && ts.isNamedImports(named))
			for (const element of named.elements) binding.names.add(element.getText());
		modules.set(key, binding);
	}
	return [...modules].map(([key, binding]) => printImport(key, binding));
}

function printImport(key: string, binding: Binding): string {
	const typeOnly = key.startsWith('type ');
	const from = JSON.stringify(typeOnly ? key.slice(5) : key);
	const parts = [
		...(binding.defaultName ? [binding.defaultName] : []),
		...(binding.namespace ? ['* as ' + binding.namespace] : []),
		...(binding.names.size ? ['{ ' + [...binding.names].join(', ') + ' }'] : [])
	];
	if (!parts.length) return 'import ' + from + ';';
	return 'import ' + (typeOnly ? 'type ' : '') + parts.join(', ') + ' from ' + from + ';';
}

function importNode(statement: string): ts.ImportDeclaration {
	const file = ts.createSourceFile('import.ts', statement, ts.ScriptTarget.Latest, true);
	const [node] = file.statements;
	if (file.statements.length !== 1 || !node || !ts.isImportDeclaration(node))
		throw new Error('Each import entry must be exactly one import statement: ' + statement);
	return node;
}

function specifier(node: ts.ImportDeclaration): string {
	if (!ts.isStringLiteral(node.moduleSpecifier)) throw new Error('Import needs a string module.');
	return node.moduleSpecifier.text;
}

/** The first syntax error in a candidate, or undefined when the file parses. */
export function syntaxProblem(source: string): string | undefined {
	const file = ts.createSourceFile('candidate.test.ts', source, ts.ScriptTarget.Latest, true);
	const diagnostics = (file as unknown as { parseDiagnostics: ts.DiagnosticWithLocation[] })
		.parseDiagnostics;
	const [first] = diagnostics;
	if (!first) return;
	const { line } = file.getLineAndCharacterOfPosition(first.start);
	const text = ts.flattenDiagnosticMessageText(first.messageText, ' ');
	return (
		'Syntax error: ' + text + ' near: ' + (source.split('\n')[line] ?? '').trim().slice(0, 160)
	);
}

/** Top-level statements a setup may not contain: tests belong to the row steps. */
export function setupProblem(setup: string): string | undefined {
	if (/^\s*(?:test|it|describe)\s*[.(]/m.test(setup))
		return 'The setup must not contain test(, it( or describe(. Return only shared constants and helper functions.';
	if (/^\s*import\s/m.test(setup))
		return 'Put import statements in the imports list, not in the setup code.';
}
