import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import type { ModuleTask } from '../src/repositories/agents-providers/ModuleTaskRepository.types';
import {
	assertLockedCases,
	pendingContractCase,
	prepareAssertionCases
} from '../scripts/contract-pipeline/contractAssertionCases';
import {
	checkAssertionTable,
	sourceContractBindings
} from '../scripts/contract-pipeline/sourceContractBindings';
import { contractDraftSchema } from '../scripts/contract-pipeline/pipelineSchemas';

it('copies only runtime source bindings and rejects omitted default/error evidence', () => {
	const bindings = sourceContractBindings({
		'src/main.ts':
			"import type { Order } from './types'; import { value as alias } from './values'; export function run() { return alias; }"
	});
	expect(bindings).toEqual({ provides: ['run'], uses: ['value from ./values'] });
	const draft = contractDraftSchema.parse({
		contract: {
			responsibility: 'Calculate an order.',
			inputs: [{ name: 'count', type: 'number', default: 2 }],
			outputs: [{ name: 'value', type: 'number' }],
			errors: [{ name: 'RangeError', type: 'error' }]
		},
		sourceBindings: bindings,
		states: [{ id: 'ready', description: 'Returns an order.' }],
		rules: ['Use the configured limits.'],
		requests: [],
		provides: [],
		uses: [],
		exampleTests: [
			{
				caseId: 'ready',
				state: 'ready',
				kind: 'state',
				subject: 'ready',
				title: 'Returns two',
				call: 'run()',
				arrange: 'Default input',
				assert: 'Returns two'
			}
		]
	});
	expect(() => checkAssertionTable(draft, bindings)).toThrow('missing error/default cases');
	for (const [kind, subject] of [
		['default', 'count'],
		['error', 'RangeError']
	] as const) {
		draft.exampleTests.push({ ...draft.exampleTests[0], kind, subject, caseId: kind });
	}
	expect(() => checkAssertionTable(draft, bindings)).not.toThrow();
});

it('generates locked named test bodies and rejects an altered case list', async () => {
	const cwd = await mkdtemp(join(tmpdir(), 'harness-contract-cases-'));
	try {
		const path = 'packages/example/test/h12bs4-contract-evidence/unit.test.ts';
		await mkdir(dirname(join(cwd, path)), { recursive: true });
		await writeFile(join(cwd, path), pendingContractCase);
		const task = {
			verificationFiles: [path],
			module: { files: [path] },
			instructions:
				'Locked\n' +
				JSON.stringify({
					exampleTests: [
						{
							caseId: 'ready-case',
							state: 'ready',
							title: 'normal result',
							call: 'run()',
							arrange: 'default fixture',
							assert: 'returns 2'
						}
					]
				})
		} as ModuleTask;
		const names = await prepareAssertionCases(task, cwd);
		expect(names).toEqual(['h12bs4 contract ready #ready-case']);
		const skeleton = await readFile(join(cwd, path), 'utf8');
		expect(skeleton).toContain('default fixture => returns 2');
		expect(skeleton).toContain('Implement this locked assertion.');
		expect(() => assertLockedCases(skeleton.replace('ready-case', 'different'), names)).toThrow(
			'altered'
		);
	} finally {
		await rm(cwd, { recursive: true, force: true });
	}
});
