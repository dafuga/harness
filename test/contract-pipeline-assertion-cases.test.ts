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
							assert: 'returns 2',
							evidence: { lane: 'browser', values: [2], throws: null }
						}
					]
				})
		} as ModuleTask;
		const names = await prepareAssertionCases(task, cwd);
		expect(names).toEqual(['h12bs4 contract ready #ready-case']);
		const skeleton = await readFile(join(cwd, path), 'utf8');
		expect(skeleton).toContain('default fixture => returns 2');
		expect(skeleton).toContain('Implement this locked assertion.');
		expect(skeleton).toContain('browserCase(async ({ page, mount })');
		expect(() => assertLockedCases(skeleton.replace('ready-case', 'different'), names)).toThrow(
			'altered'
		);
	} finally {
		await rm(cwd, { recursive: true, force: true });
	}
});

it('rejects a browser result asserted against a substring and an error checked only by message', async () => {
	const evidence = await import('../scripts/contract-pipeline/contractAssertionCases');
	const browser = {
		lane: 'browser',
		values: ['Done', 2],
		throws: null
	} as const;
	const browserBody =
		"test('loaded', () => { expect(html).toContain('Done'); expect(count).toBe(2); });";
	expect(() => evidence.verifyCaseOperands(browserBody, 'loaded', browser)).toThrow(
		'browser action'
	);
	const valid =
		"test('loaded', () => browserCase(async ({ page, mount }) => { await mount('src/Example.svelte'); await page.getByRole('button').click(); expect(await page.title()).toBe('Done'); expect(count).toBe(2); }));";
	expect(() => evidence.verifyCaseOperands(valid, 'loaded', browser)).not.toThrow();
	expect(() =>
		evidence.verifyCaseOperands(
			valid.replace("toBe('Done')", "toContain('Done')"),
			'loaded',
			browser
		)
	).toThrow('missing exact');
	const error = {
		lane: 'node',
		values: [],
		throws: { className: 'RangeError', message: 'Too short' }
	} as const;
	expect(() =>
		evidence.verifyCaseOperands(
			"test('error', () => expect(run).toThrow('Too short'));",
			'error',
			error
		)
	).toThrow('exact thrown');
	expect(() =>
		evidence.verifyCaseOperands(
			"test('error', async () => { await expectContractError(() => run(0), RangeError, 'Too short'); });",
			'error',
			error
		)
	).not.toThrow();
});

it('accepts a passing row with an awaited exact error assertion helper', async () => {
	const { verifyPassingAssertionCases } =
		await import('../scripts/contract-pipeline/verifyPassingAssertionCases');
	const name = 'h12bs4 contract invalid #zero';
	const source = [
		'// @harness-contract-cases ' + JSON.stringify([name]),
		'test(' +
			JSON.stringify(name) +
			", async () => { await expectContractError(() => run(0), RangeError, 'Too short'); });"
	].join('\n');
	expect(verifyPassingAssertionCases('test.ts', source, new Set([name]))).toEqual([name]);
	expect(() => verifyPassingAssertionCases('test.ts', source, new Set())).toThrow(
		'Missing passing contract assertions'
	);
});
