import { expect, it } from 'vitest';
import type { StepCase } from '../scripts/contract-pipeline/stepAssemble';
import type { StepAsk } from '../scripts/contract-pipeline/stepAsk';
import { bodyProblem } from '../scripts/contract-pipeline/stepGuards';
import { literalLines, rowLiterals } from '../scripts/contract-pipeline/stepLiterals';
import { casePrompt } from '../scripts/contract-pipeline/stepPrompts';
import { reviewPrompt, reviewRows } from '../scripts/contract-pipeline/stepReview';

const test: StepCase = { name: 'row #attach', comment: '', browser: false, evidence: null };
const row = {
	title: 'Attach frame content',
	arrange: "uuid () => 'a1'; client {name:'c'}; the service's frames are collected.",
	call: 'service.bind(send) with label "Sort"',
	assert: "First frame JSON has id 'a1'."
};
const passing = { name: test.name, ok: true, attempts: 1, imports: [], body: 'expect(1).toBe(1);' };

it('reads the quoted fixture values of a row and skips apostrophes inside words', () => {
	expect(rowLiterals(row)).toEqual(['a1', 'c', 'Sort']);
	expect(literalLines(row)[0]).toContain('"a1", "c", "Sort"');
	expect(literalLines({ arrange: 'no values', call: 'run()' })).toEqual([]);
	expect(casePrompt(row, test, 'top')).toContain('exact fixture values from the row');
});

it('refuses a body that replaces the fixture values the row names', () => {
	const renamed =
		"const s = make({ name: 'fixture' }, () => 'a1', 'Sort');\nexpect(s.id).toBe('a1');";
	expect(bodyProblem(renamed, test, row)).toContain('fixture value "c"');
	const exact = "const s = make({ name: 'c' }, () => 'a1', 'Sort');\nexpect(s.id).toBe('a1');";
	expect(bodyProblem(exact, test, row)).toBe(undefined);
	const shared = "const s = make(client, uuid, 'Sort');\nexpect(s.id).toBe('a1');";
	expect(bodyProblem(shared, test, row, 'const client = { name: "c" };')).toBe(undefined);
	expect(bodyProblem(renamed, test)).toBe(undefined);
});

async function review(replies: unknown[], failing: (body: string) => string | undefined) {
	const prompts: string[] = [];
	const checked: string[] = [];
	const ask: StepAsk = async ({ prompt }) => {
		prompts.push(prompt);
		const reply = replies.shift();
		if (reply === undefined) throw new Error('No scripted reply');
		return reply;
	};
	const [outcome] = await reviewRows(
		{
			rows: [row],
			cases: [test],
			top: 'TOP',
			ask,
			signal: new AbortController().signal,
			width: 1,
			check: async (_test, candidate) => {
				checked.push(candidate.body);
				return failing(candidate.body);
			}
		},
		[passing]
	);
	return { outcome, prompts, checked };
}

it('keeps a passed row the review calls proven without running anything', async () => {
	const reply = { verdict: 'proven', reason: 'All five hold.', imports: [], body: '' };
	const { outcome, prompts, checked } = await review([reply], () => undefined);
	expect(outcome).toBe(passing);
	expect(checked).toEqual([]);
	expect(prompts[0]).toContain('Body under review:\nexpect(1).toBe(1);');
	expect(prompts[0]).toContain('Arrange: ' + row.arrange);
});

it('replaces a weak row only with a corrected body that passes the same check', async () => {
	const stronger = "console.log('OBSERVED', id);\nexpect(id).toBe('a1');";
	const weak = { verdict: 'weak', reason: 'Fixture renamed.', imports: [], body: stronger };
	const { outcome, checked } = await review([weak], () => undefined);
	expect(checked).toEqual([stronger]);
	expect(outcome.body).toBe("expect(id).toBe('a1');");
	expect(outcome.ok).toBe(true);
});

it('keeps the passing body when the corrected one fails twice', async () => {
	const weak = {
		verdict: 'weak',
		reason: 'State not set up.',
		imports: [],
		body: 'expect(2).toBe(3);'
	};
	const { outcome, prompts, checked } = await review([weak, { ...weak }], () => 'expected 3');
	expect(checked).toHaveLength(2);
	expect(outcome).toBe(passing);
	expect(prompts[1]).toContain('DID NOT PASS');
	expect(prompts[1]).toContain('expected 3');
	expect(reviewPrompt(row, test, 'TOP', 'body')).not.toContain('DID NOT PASS');
});
