// @harness-uid u_h2cj5iwl23
import { readFile, realpath, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { ModuleTask } from '../../src/repositories/agents-providers/ModuleTaskRepository.types';
import type { Draft } from './pipeline.types';

export const unchangedAssertionFailure = 'H12BS4_CONTRACT_ASSERTION_FAILURE: ';
export class ContractAssertionFailure extends Error {}

const marker = '// @harness-contract-cases ';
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
	const file = resolve(cwd, path);
	if (!task.module.files.includes(path) || (await realpath(file)) !== file)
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
			return `// ${evidence}\ntest(${JSON.stringify(names[index])}, () => { throw new Error('Implement this locked assertion.'); });`;
		});
		await writeFile(
			file,
			[marker + JSON.stringify(names), "import { expect, test } from 'vitest';", ...tests, ''].join(
				'\n'
			)
		);
	} else assertLockedCases(current, names);
	return names;
}

export function assertLockedCases(source: string, expected: string[]) {
	const actual = assertionNames(source);
	if (JSON.stringify(actual) !== JSON.stringify(expected))
		throw new Error('Contract test altered its locked assertion list.');
}
