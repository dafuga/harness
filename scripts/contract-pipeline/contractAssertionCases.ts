// @harness-uid u_h2cj5iwl23
import { readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import ts from 'typescript';
import type { ModuleTask } from '../../src/repositories/agents-providers/ModuleTaskRepository.types';
import type { Draft } from './pipeline.types';
import { verifyCaseOperands, type CaseEvidence } from './assertionOperands';
export { verifyCaseOperands } from './assertionOperands';

export const unchangedAssertionFailure = 'H12BS4_CONTRACT_ASSERTION_FAILURE: ';
export class ContractAssertionFailure extends Error {}

const marker = '// @harness-contract-cases ';
export const evidenceMarker = '// @harness-assertion-operands ';
export const pendingContractCase = 'Harness contract cases await a locked draft';

export function generatedContractTest(paths: string[] = []): string | undefined {
	return paths.find(
		(file) => file.includes('/test/h12bs4-contract-evidence/') && file.endsWith('.test.ts')
	);
}

export function assertionNames(source: string): string[] {
	const header = source.split('\n', 1)[0];
	if (!header.startsWith(marker))
		throw new Error('Contract test must retain its locked assertion list.');
	const names: unknown = JSON.parse(header.slice(marker.length));
	if (!Array.isArray(names) || !names.length || names.some((name) => typeof name !== 'string'))
		throw new Error('Contract test has an invalid assertion list.');
	return names;
}

export async function prepareAssertionCases(task: ModuleTask, cwd: string): Promise<string[]> {
	const path = generatedContractTest(task.verificationFiles);
	if (!path || !task.instructions) return [];
	const details = JSON.parse(task.instructions.slice(task.instructions.indexOf('\n') + 1)) as Pick<
		Draft,
		'exampleTests'
	>;
	const names = details.exampleTests.map(
		({ state, caseId }, index) => `h12bs4 contract ${state} #${caseId ?? index + 1}`
	);
	const evidence = details.exampleTests.map((row) => row.evidence ?? null);
	const file = resolve(cwd, path);
	if (
		!task.module.files.includes(path) ||
		(await realpath(file)) !== resolve(await realpath(cwd), path)
	)
		throw new Error('Contract assertion file is outside the admitted scope.');
	const current = await readFile(file, 'utf8');
	if (current.includes(pendingContractCase)) {
		const tests = details.exampleTests.map((row, index) => {
			const description =
				index +
				1 +
				' ' +
				row.title +
				': ' +
				row.call +
				' with ' +
				row.arrange +
				' => ' +
				row.assert;
			const evidence = description.replace(/[\r\n\u2028\u2029]/g, ' ').replace(/\*\//g, '* /');
			const body = "{ throw new Error('Implement this locked assertion.'); }";
			return row.evidence?.lane === 'browser'
				? `// ${evidence}\ntest(${JSON.stringify(names[index])}, () => browserCase(async ({ page, mount }) => ${body}), 40_000);`
				: `// ${evidence}\ntest(${JSON.stringify(names[index])}, async () => ${body});`;
		});
		await writeFile(
			file,
			[
				marker + JSON.stringify(names),
				evidenceMarker + JSON.stringify(evidence),
				"import { expect, test } from 'vitest';",
				...caseImports(path, evidence),
				...tests,
				''
			].join('\n')
		);
	} else assertLockedCases(current, names, evidence);
	return names;
}

export function assertLockedCases(
	source: string,
	expected: string[],
	operands?: (CaseEvidence | null)[]
) {
	const actual = assertionNames(source);
	if (JSON.stringify(actual) !== JSON.stringify(expected))
		throw new Error('Contract test altered its locked assertion list.');
	if (
		operands?.some(Boolean) &&
		JSON.stringify(assertionOperands(source)) !== JSON.stringify(operands)
	)
		throw new Error('Contract test altered its locked assertion operands.');
}

export function assertionOperands(source: string): (CaseEvidence | null)[] {
	const header = source.split('\n', 2)[1];
	return header?.startsWith(evidenceMarker) ? JSON.parse(header.slice(evidenceMarker.length)) : [];
}

export function verifyLockedOperands(source: string, path: string): void {
	const names = assertionNames(source);
	const operands = assertionOperands(source);
	if (operands.some(Boolean)) verifyEvidenceImports(source, path, operands);
	operands.forEach((row, index) => {
		if (row) verifyCaseOperands(source, names[index], row);
	});
}

function caseImports(path: string, evidence: (CaseEvidence | null)[]): string[] {
	return evidenceHelpers(evidence).map(
		(name) =>
			`import { ${name} } from '${relative(dirname(path), 'scripts/contract-pipeline/' + name)}';`
	);
}

function verifyEvidenceImports(source: string, path: string, evidence: (CaseEvidence | null)[]) {
	const body = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
	const imports = new Set(
		body.statements.flatMap((statement) => {
			if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier))
				return [];
			const bindings = statement.importClause?.namedBindings;
			return bindings && ts.isNamedImports(bindings)
				? bindings.elements
						.filter((element) => !element.propertyName)
						.map(
							(element) =>
								element.name.text + ':' + statement.moduleSpecifier.getText(body).slice(1, -1)
						)
				: [];
		})
	);
	for (const name of evidenceHelpers(evidence)) {
		if (!imports.has(name + ':' + relative(dirname(path), 'scripts/contract-pipeline/' + name)))
			throw new Error('Use the trusted ' + name + ' helper from the generated skeleton.');
	}
}

function evidenceHelpers(evidence: (CaseEvidence | null)[]) {
	return [
		...(evidence.some((row) => row?.lane === 'browser') ? ['browserCase'] : []),
		...(evidence.some((row) => row?.throws) ? ['expectContractError'] : [])
	];
}
