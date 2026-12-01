// @harness-uid u_h2cj5iwl23
import { z } from 'zod';
import type { CaseEvidence } from './assertionOperands';
import { evidenceMarker } from './contractAssertionCases';
import type { StepCase } from './stepAssemble';
import { askStep } from './stepAsk';
import type { CaseOptions, CaseStart, StepOutcome } from './stepCase';
import { runLimited } from './stepLimit';
import type { StepRow } from './stepPrompts';

const text = z.string().min(3).max(1_500);
const operand = z.union([z.string().max(400), z.number(), z.boolean(), z.null()]);
export const rowRepairReply = z.strictObject({
	verdict: z.enum(['row-corrected', 'row-kept']),
	reason: z.string().min(3).max(600),
	arrange: text,
	call: text,
	assert: text,
	values: z.array(operand).max(8),
	throws: z.strictObject({ className: z.string().min(1), message: z.string() }).nullable()
});

type Texts = Pick<StepRow, 'arrange' | 'call' | 'assert'>;
type Locked = Texts & { values: CaseEvidence['values']; throws: CaseEvidence['throws'] };
export interface RowRevision {
	verdict: 'row-corrected' | 'row-kept';
	reason: string;
	before: Locked;
	after: Locked;
}

/**
 * What a failed run says about the row, or undefined when the fault is plainly the test body's
 * (refused before running, no code, a syntax error). Two equal signatures in a row mean the row
 * waits for something the module does not do with this fixture.
 */
export function failureSignature(diagnostic: string): string | undefined {
	if (/^(?:Rejected before running|Syntax error|The reply did not contain)/.test(diagnostic))
		return;
	if (/Timeout \d+ms exceeded/.test(diagnostic)) return 'not-drawn';
	const assertion = /AssertionError: ([^\n]{0,240})/.exec(diagnostic)?.[1];
	return assertion && 'assert: ' + assertion;
}

/**
 * Rows that still fail go back to the contract author once, with the last test body and the exact
 * result of its run (the printed page included). The corrected row replaces the locked one in the
 * skeleton and Haiku writes it again. Every revision is returned on the outcome, never hidden.
 */
export async function repairRows(
	options: CaseOptions,
	outcomes: StepOutcome[],
	width: number,
	rebuild: (test: StepCase, index: number, start: CaseStart) => Promise<StepOutcome>
): Promise<StepOutcome[]> {
	const repair = options.repair;
	if (!repair || outcomes.every((outcome) => outcome.ok)) return outcomes;
	const proven = outcomes.filter((outcome) => outcome.ok && outcome.body).slice(0, 2);
	return runLimited(outcomes, width, async (outcome, index) => {
		if (outcome.ok) return outcome;
		const test = options.skeleton.cases[index];
		const request = {
			step: 'row-' + (index + 1),
			attempt: 1,
			prompt: repairPrompt(options.rows[index], test, outcome)
		};
		const reply = await askStep(repair, options.signal, request, rowRepairReply);
		const revised = 'problem' in reply ? undefined : applyRevision(options, index, reply.data);
		options.record?.({
			event: 'row-repair',
			row: test.name,
			revised: revised ?? null,
			problem: 'problem' in reply ? reply.problem : undefined
		});
		if (!revised) return outcome;
		const examples = proven.map(({ name, body }) => ({ name, body }));
		const built = await rebuild(test, index, { from: outcome, examples, tries: 2, fresh: true });
		return { ...built, revised };
	});
}

function repairPrompt(row: StepRow, test: StepCase, outcome: StepOutcome): string {
	return [
		'THIS REQUEST IS DIFFERENT FROM THE RULES ABOVE: you are the contract author. Return a corrected contract row, not test code.',
		'A script asked for the test of one locked row ' +
			outcome.attempts +
			' times and ran each one against the real module. Every run failed. The module source above is correct and is the only truth.',
		'Locked row: ' + JSON.stringify({ title: row.title, ...lockedOf(row, test.evidence) }),
		'Lane: ' + (test.browser ? 'real browser (mount + Playwright)' : 'Node'),
		'Last test body:',
		outcome.body || '(none)',
		'Exact result of its run (RENDERED/OBSERVED lines show what the module really drew or returned):',
		outcome.diagnostic ?? '(none)',
		'',
		'Read the source for the branch this row names and decide:',
		'- "row-corrected": the row expects something the module does not do. The expected literal is wrong (e.g. the source sends POST, the row says GET), or the fixture in Arrange cannot make the module draw or return it (a missing prop, flag, list item, awaited value or user action the source requires first). Correct the row from the source.',
		'- "row-kept": the row is right and only the test was wrong. Keep assert, values and throws exactly, and rewrite Arrange and Call so they spell out every fixture value, the mount options and the exact element (tag, class, role, attribute as the source writes them) to act on and to read.',
		'Rules for the returned row:',
		'- Keep the same behavior, title and lane. Never replace it with an easier or unrelated claim, and never make it vacuous.',
		'- `arrange` names concrete fixture values for every input the source reads on the way to the asserted result. `call` is the exact call or user action. `assert` states each observed property and its expected literal.',
		'- `values` lists every expected literal of `assert` (strings, numbers, booleans, null), each one a value the test can compare with toBe/toEqual. At least one value unless the row asserts a thrown error.',
		'- `throws` is null unless the row asserts a thrown or rejected error; then give the exact class name and message from the source.',
		'- An absent element is asserted through something that IS drawn by the same render (and a count of 0 only after the same locator was first shown present).'
	].join('\n');
}

const lockedOf = (row: Texts, evidence: CaseEvidence | null): Locked => ({
	arrange: row.arrange,
	call: row.call,
	assert: row.assert,
	values: evidence?.values ?? [],
	throws: evidence?.throws ?? null
});

/** Replace the locked row in place: prompt row, case evidence, case comment and the file's operand header. */
function applyRevision(
	options: CaseOptions,
	index: number,
	reply: z.infer<typeof rowRepairReply>
): RowRevision | undefined {
	const test = options.skeleton.cases[index];
	const row = options.rows[index];
	const was = test.evidence;
	// The error helper is imported only for rows that asserted an error from the start.
	const throws = was?.throws ? (reply.throws ?? was.throws) : null;
	if (!was || (!throws && !reply.values.length)) return;
	const evidence: CaseEvidence = { lane: was.lane, values: reply.values, throws };
	const before = lockedOf(row, was);
	const next = { ...row, arrange: reply.arrange, call: reply.call, assert: reply.assert, evidence };
	options.rows[index] = next;
	test.evidence = evidence;
	const comment = `${index + 1} ${row.title}: ${next.call} with ${next.arrange} => ${next.assert}`;
	test.comment = '// ' + comment.replace(/[\r\n\u2028\u2029]/g, ' ').replace(/\*\//g, '* /');
	const { headers, cases } = options.skeleton;
	if (headers[1]?.startsWith(evidenceMarker))
		headers[1] = evidenceMarker + JSON.stringify(cases.map((item) => item.evidence));
	return { verdict: reply.verdict, reason: reply.reason, before, after: lockedOf(next, evidence) };
}
