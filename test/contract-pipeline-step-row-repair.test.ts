import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import type { CaseEvidence } from '../scripts/contract-pipeline/assertionOperands';
import { verifyLockedOperands } from '../scripts/contract-pipeline/contractAssertionCases';
import { readSkeleton } from '../scripts/contract-pipeline/stepAssemble';
import type { StepAsk } from '../scripts/contract-pipeline/stepAsk';
import { stepBuild } from '../scripts/contract-pipeline/stepBuild';

const names = ['h12bs4 contract ok #sum', 'h12bs4 contract rejected #negative'];
const evidence: CaseEvidence[] = [
	{ lane: 'node', values: [3], throws: null },
	{ lane: 'node', values: [], throws: { className: 'RangeError', message: 'No negatives.' } }
];
const placeholder = "async () => { throw new Error('Implement this locked assertion.'); });";
const skeletonSource = [
	'// @harness-contract-cases ' + JSON.stringify(names),
	'// @harness-assertion-operands ' + JSON.stringify(evidence),
	"import { expect, test } from 'vitest';",
	"import { expectContractError } from 'scripts/contract-pipeline/expectContractError';",
	'// 1 Sum: add(2, 2) with two numbers => 3',
	`test(${JSON.stringify(names[0])}, ${placeholder}`,
	'// 2 Negative: add(-1, 2) with a negative => RangeError',
	`test(${JSON.stringify(names[1])}, ${placeholder}`,
	''
].join('\n');
const lockedRows = () => [
	{
		title: 'Sum',
		arrange: 'two numbers',
		call: 'add(2, 2)',
		assert: 'returns 3',
		evidence: evidence[0]
	},
	{ title: 'Negative', arrange: 'a negative', call: 'add(-1, 2)', assert: 'throws RangeError' }
];
const testPath = 'generated.test.ts';
const directories: string[] = [];
const setup = { imports: ["import { add } from './add';"], setup: 'const two = 2;' };
const negative = {
	imports: [],
	body: "await expectContractError(() => add(-1, 2), RangeError, 'No negatives.');"
};
const wrong = (first: string) => ({ imports: [], body: `expect(add(${first}, 2)).toBe(3);` });
const corrected = {
	verdict: 'row-corrected',
	reason: 'add(2, 2) returns 4 in the source.',
	guidance: 'Call add with the shared constant.',
	arrange: 'the numbers 2 and 2',
	call: 'add(2, 2)',
	assert: 'returns 4',
	values: [4],
	throws: null
};

const revision = {
	verdict: 'row-corrected' as const,
	reason: 'add(2, 2) returns 4 in the source.',
	guidance: 'Call add with the shared constant.',
	before: {
		arrange: 'two numbers',
		call: 'add(2, 2)',
		assert: 'returns 3',
		values: [3],
		throws: null
	},
	after: {
		arrange: 'the numbers 2 and 2',
		call: 'add(2, 2)',
		assert: 'returns 4',
		values: [4],
		throws: null
	}
};

afterEach(async () => {
	for (const directory of directories.splice(0)) await rm(directory, { recursive: true });
});

async function run(replies: Record<string, unknown[]>, repairs: boolean, bad = '.toBe(3)') {
	const cwd = await mkdtemp(join(tmpdir(), 'step-row-repair-'));
	directories.push(cwd);
	const prompts: { step: string; prompt: string }[] = [];
	const ask: StepAsk = async ({ step, prompt }) => {
		prompts.push({ step, prompt });
		const reply = replies[step]?.shift();
		if (reply === undefined) throw new Error('No scripted reply for ' + step);
		return reply;
	};
	const rows = lockedRows();
	const result = await stepBuild({
		cwd,
		testPath,
		rows,
		skeleton: readSkeleton(skeletonSource, evidence),
		ask,
		repair: repairs ? ask : undefined,
		check: async (file) => {
			const source = await readFile(join(cwd, file), 'utf8');
			const diagnostic = source.includes(bad) ? 'AssertionError: expected 4 to be 3' : '';
			return { ok: !diagnostic, diagnostic, durationMs: 1 };
		},
		signal: new AbortController().signal,
		parallel: 1,
		attempts: 3
	});
	return { result, prompts, rows, cwd };
}

it('sends a row that fails the same way twice back to the contract author once and builds the corrected row', async () => {
	const { result, prompts, rows, cwd } = await run(
		{
			setup: [setup],
			'case-1': [wrong('two'), wrong('2'), { imports: [], body: 'expect(add(two, 2)).toBe(4);' }],
			'case-2': [negative],
			'row-1': [corrected]
		},
		true
	);
	expect(result.failed).toEqual([]);
	expect(prompts.map(({ step }) => step)).toEqual([
		'setup',
		'case-1',
		'case-1',
		'row-1',
		'case-1',
		'case-2'
	]);
	const [repair, rebuilt] = prompts.slice(3, 5).map(({ prompt }) => prompt);
	expect(repair).toContain('AssertionError: expected 4 to be 3');
	expect(repair).toContain('expect(add(2, 2)).toBe(3);');
	expect(repair).toContain('"values":[3]');
	expect(rebuilt).toContain('Assert: returns 4');
	expect(rebuilt).toContain('Follow this: Call add with the shared constant.');
	expect(rebuilt).not.toContain('WAS RUN BY THE SCRIPT AND DID NOT PASS');
	expect(result.outcomes[0]).toMatchObject({ ok: true, attempts: 3 });
	expect(result.outcomes[0].revised).toEqual(revision);
	expect(rows[0]).toMatchObject({ assert: 'returns 4', evidence: { lane: 'node', values: [4] } });
	const written = await readFile(join(cwd, testPath), 'utf8');
	const operands = [{ ...evidence[0], values: [4] }, evidence[1]];
	expect(written.split('\n')[1]).toBe('// @harness-assertion-operands ' + JSON.stringify(operands));
	expect(written).toContain('// 1 Sum: add(2, 2) with the numbers 2 and 2 => returns 4');
	expect(() => verifyLockedOperands(written, testPath)).not.toThrow();
});

it("keeps a right row exactly as locked and hands the author's advice to the test writer", async () => {
	const body = (first: string) => ({ imports: [], body: `expect(add(${first}, 1)).toBe(3);` });
	const kept = { ...corrected, verdict: 'row-kept', values: [99], assert: 'returns 99' };
	const { result, prompts, rows } = await run(
		{
			setup: [setup],
			'case-1': [body('one'), body('1'), wrong('1')],
			'case-2': [negative],
			'row-1': [kept]
		},
		true,
		', 1)'
	);
	expect(result.failed).toEqual([]);
	expect(result.outcomes[0].revised).toMatchObject({
		verdict: 'row-kept',
		before: revision.before,
		after: revision.before
	});
	expect(rows[0]).toMatchObject({ assert: 'returns 3', evidence: { values: [3] } });
	expect(result.source.split('\n').slice(0, 2)).toEqual(skeletonSource.split('\n').slice(0, 2));
	const last = prompts.filter(({ step }) => step === 'case-1').at(-1)!.prompt;
	expect(last).toContain('Follow this: Call add with the shared constant.');
	expect(last).toContain('Assert: returns 3');
});

it('keeps the locked row and reports it failed when the author returns no provable value', async () => {
	const { result, prompts, rows } = await run(
		{
			setup: [setup],
			'case-1': [wrong('two'), wrong('2')],
			'case-2': [negative],
			'row-1': [{ ...corrected, values: [] }]
		},
		true
	);
	expect(result.failed.map(({ name, attempts }) => [name, attempts])).toEqual([[names[0], 2]]);
	expect(result.failed[0].revised).toBeUndefined();
	expect(prompts.filter(({ step }) => step === 'row-1')).toHaveLength(1);
	expect(rows[0].assert).toBe('returns 3');
	expect(result.source.split('\n')[1]).toBe(skeletonSource.split('\n')[1]);
});

it('spends every Haiku try and never changes a row when no contract author is given', async () => {
	const tries = ['two', '2', '1 + 1', '4 / 2', '3 - 1', '6 / 3'].map(wrong);
	const { result, prompts } = await run(
		{ setup: [setup], 'case-1': tries, 'case-2': [negative] },
		false
	);
	expect(result.failed.map(({ name, attempts }) => [name, attempts])).toEqual([[names[0], 6]]);
	expect(prompts.some(({ step }) => step.startsWith('row-'))).toBe(false);
});
