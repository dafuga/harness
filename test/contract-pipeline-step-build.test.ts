import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import type { CaseEvidence } from '../scripts/contract-pipeline/assertionOperands';
import { verifyLockedOperands } from '../scripts/contract-pipeline/contractAssertionCases';
import { mergeImports, readSkeleton } from '../scripts/contract-pipeline/stepAssemble';
import type { StepAsk } from '../scripts/contract-pipeline/stepAsk';
import { stepBuild } from '../scripts/contract-pipeline/stepBuild';
import { cleanDiagnostic, readReport, stepWorkspace } from '../scripts/contract-pipeline/stepCheck';
import {
	casePrompt,
	requirementLines,
	setupPrompt
} from '../scripts/contract-pipeline/stepPrompts';

const names = ['h12bs4 contract ok #sum', 'h12bs4 contract rejected #negative'];
const evidence: CaseEvidence[] = [
	{ lane: 'node', values: [3], throws: null },
	{ lane: 'node', values: [], throws: { className: 'RangeError', message: 'No negatives.' } }
];
const skeletonSource = [
	'// @harness-contract-cases ' + JSON.stringify(names),
	'// @harness-assertion-operands ' + JSON.stringify(evidence),
	"import { expect, test } from 'vitest';",
	"import { expectContractError } from 'scripts/contract-pipeline/expectContractError';",
	'// 1 Sum: add(1, 2) with two numbers => 3',
	`test(${JSON.stringify(names[0])}, async () => { throw new Error('Implement this locked assertion.'); });`,
	'// 2 Negative: add(-1, 2) with a negative => RangeError',
	`test(${JSON.stringify(names[1])}, async () => { throw new Error('Implement this locked assertion.'); });`,
	''
].join('\n');
const rows = [
	{ title: 'Sum', arrange: 'two numbers', call: 'add(1, 2)', assert: 'returns 3' },
	{ title: 'Negative', arrange: 'a negative', call: 'add(-1, 2)', assert: 'throws RangeError' }
];
const testPath = 'generated.test.ts';
const directories: string[] = [];

afterEach(async () => {
	for (const directory of directories.splice(0)) await rm(directory, { recursive: true });
});

async function run(
	replies: Record<string, unknown[]>,
	failing: (source: string) => string | undefined
) {
	const cwd = await mkdtemp(join(tmpdir(), 'step-build-'));
	directories.push(cwd);
	const prompts: { step: string; prompt: string }[] = [];
	const checked: string[] = [];
	const ask: StepAsk = async ({ step, prompt }) => {
		prompts.push({ step, prompt });
		const reply = replies[step]?.shift();
		if (reply === undefined) throw new Error('No scripted reply for ' + step);
		return reply;
	};
	const result = await stepBuild({
		cwd,
		testPath,
		rows,
		skeleton: readSkeleton(skeletonSource, evidence),
		ask,
		check: async (file) => {
			checked.push(file);
			const diagnostic = failing(await readFile(join(cwd, file), 'utf8'));
			return { ok: !diagnostic, diagnostic: diagnostic ?? '', durationMs: 1 };
		},
		signal: new AbortController().signal,
		parallel: 1,
		attempts: 3
	});
	return { result, prompts, checked, cwd };
}

const setup = { imports: ["import { add } from './add';"], setup: 'const one = 1;' };
const sum = { imports: [], body: 'expect(add(one, 2)).toBe(3);' };
const negative = {
	imports: [],
	body: "await expectContractError(() => add(-1, 2), RangeError, 'No negatives.');"
};

it('builds the file from one checked reply per step and keeps the locked headers', async () => {
	const { result, prompts, checked, cwd } = await run(
		{ setup: [setup], 'case-1': [sum], 'case-2': [negative] },
		() => undefined
	);
	expect(result.failed).toEqual([]);
	expect(prompts.map(({ step }) => step)).toEqual(['setup', 'case-1', 'case-2']);
	expect(checked).toEqual([
		'generated.setup.step.test.ts',
		'generated.case-1.step.test.ts',
		'generated.case-2.step.test.ts',
		testPath
	]);
	const written = await readFile(join(cwd, testPath), 'utf8');
	expect(written).toBe(result.source);
	expect(written.split('\n').slice(0, 2)).toEqual(skeletonSource.split('\n').slice(0, 2));
	expect(() => verifyLockedOperands(written, testPath)).not.toThrow();
	expect(await readdir(cwd)).toEqual([testPath]);
});

it('rejects a body without the locked literal before running it and repairs with the exact result', async () => {
	const { result, prompts, checked } = await run(
		{
			setup: [setup],
			'case-1': [
				{ imports: [], body: 'expect(add(one, 2)).toBeGreaterThan(2);' },
				{ imports: [], body: 'expect(add(one, 1)).toBe(3);' },
				sum
			],
			'case-2': [negative]
		},
		(source) => (source.includes('add(one, 1)') ? 'AssertionError: expected 2 to be 3' : undefined)
	);
	expect(result.outcomes.map(({ ok, attempts }) => [ok, attempts])).toEqual([
		[true, 3],
		[true, 1]
	]);
	const repairs = prompts.filter(({ step }) => step === 'case-1').map(({ prompt }) => prompt);
	expect(repairs[1]).toContain('missing exact assertion operands [3]');
	expect(repairs[1]).toContain('expect(add(one, 2)).toBeGreaterThan(2);');
	expect(repairs[2]).toContain('AssertionError: expected 2 to be 3');
	expect(checked.filter((file) => file.includes('case-1'))).toHaveLength(2);
});

it('retries a failed row with a proven sibling, then leaves it on the failing placeholder', async () => {
	const { result, prompts } = await run(
		{
			setup: [{ imports: [], setup: "test('x', () => {});" }, setup],
			'case-1': [sum],
			'case-2': Array.from({ length: 6 }, () => negative)
		},
		(source) => (source.includes('add(-1, 2)') ? 'expected Error to be RangeError' : undefined)
	);
	expect(result.failed.map(({ name, diagnostic }) => [name, diagnostic])).toEqual([
		[names[1], 'expected Error to be RangeError']
	]);
	const second = prompts.filter(({ step }) => step === 'case-2');
	expect(second).toHaveLength(6);
	expect(second[2].prompt).not.toContain('that PASSED');
	expect(second[3].prompt).toContain('that PASSED');
	expect(second[3].prompt).toContain(
		'--- body of "h12bs4 contract ok #sum"\nexpect(add(one, 2)).toBe(3);'
	);
	expect(second[3].prompt).toContain('ATTEMPT 3 WAS RUN BY THE SCRIPT AND DID NOT PASS');
	expect(result.failed[0].attempts).toBe(6);
	expect(result.assembly).toBeUndefined();
	expect(result.source).toContain("throw new Error('Implement this locked assertion.');");
	expect(result.source).toContain('expect(add(one, 2)).toBe(3);');
});

it('spells out every locked requirement of a row in its step prompt', () => {
	const [first, second] = readSkeleton(skeletonSource, evidence).cases;
	expect(requirementLines(first.evidence, false).join('\n')).toContain('toBe(3)');
	const prompt = casePrompt(rows[1], second, 'TOP');
	expect(prompt).toContain(
		'await expectContractError(() => <the real call>, RangeError, "No negatives.");'
	);
	expect(prompt).toContain('Call: add(-1, 2)');
	expect(prompt).not.toContain('add(1, 2)');
	expect(setupPrompt(rows, 'TOP')).toContain('2. a negative -> add(-1, 2)');
});

it('merges imports by module and cleans a failure report for the next prompt', () => {
	expect(
		mergeImports(["import { expect, test } from 'vitest';", "import { vi, expect } from 'vitest';"])
	).toEqual(['import { expect, test, vi } from "vitest";']);
	expect(stepWorkspace('packages/remote/test/a.test.ts')).toBe('packages/remote');
	expect(stepWorkspace('test/a.test.ts')).toBe('.');
	const report = {
		testResults: [
			{
				assertionResults: [
					{
						status: 'failed',
						fullName: 'a',
						failureMessages: [
							'expected 1 to be 2\n    at /repo/x.ts:1:1\n    at /repo/node_modules/v.js:2:2'
						]
					}
				]
			}
		]
	};
	expect(readReport(report, '', '/repo')).toEqual({
		ok: false,
		diagnostic: 'expected 1 to be 2\n    at /x.ts:1:1'.replace('/x.ts', 'x.ts')
	});
	expect(cleanDiagnostic('', '/repo')).toBe('The test run failed without a message.');
});
