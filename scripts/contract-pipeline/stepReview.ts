// @harness-uid u_h2cj5iwl23
import { z } from 'zod';
import type { StepCase } from './stepAssemble';
import { askStep, type StepAsk } from './stepAsk';
import { stripObservations } from './stepGuards';
import { runLimited } from './stepLimit';
import { literalLines } from './stepLiterals';
import { requirementLines, type StepRow } from './stepPrompts';

export const reviewReply = z.strictObject({
	verdict: z.enum(['proven', 'weak']),
	reason: z.string().max(600),
	imports: z.array(z.string().min(8).max(400)).max(12),
	body: z.string().max(12_000)
});

type Reviewed = { name: string; ok: boolean; attempts: number; imports: string[]; body: string };
type Candidate = { imports: string[]; body: string };

export interface StepReviewOptions {
	rows: StepRow[];
	cases: StepCase[];
	top: string;
	ask: StepAsk;
	signal: AbortSignal;
	width: number;
	/** The same machine check a first build of the row must pass. */
	check: (test: StepCase, candidate: Candidate, index: number) => Promise<string | undefined>;
	record?: (event: Record<string, unknown>) => void;
}

const points = [
	'1. Arrange: every state the row names is really set up before the call. A state such as "bound", "waiting" or "open" must be produced by the real steps that lead to it (the answer delivered, the request listed), not assumed.',
	'2. Fixture: the values the row names are the values used, not other names or values.',
	'3. Probe: every selector, regex or lookup can match what the module source really writes. A result of 0, false, "" or null must come from a probe that WOULD find the element when it is present: copy the tag, class or attribute from the source markup, never one the source does not write.',
	'4. Assert: each expected value is compared with the whole real observed value: not its first character, not a literal that is no part of the fixture, not a DOM value when the row is about a bound prop or a callback argument.',
	'5. Every computed value is asserted or removed, and no assertion is repeated.'
];

/** One short review call per passed row; a weak row is replaced only by a body that passes again. */
export async function reviewRows<T extends Reviewed>(
	options: StepReviewOptions,
	outcomes: T[]
): Promise<T[]> {
	return runLimited(options.cases, options.width, async (test, index) => {
		const outcome = outcomes[index];
		if (!outcome.ok || !outcome.body) return outcome;
		const better = await reviewRow(options, test, index, outcome);
		return better ? { ...outcome, ...better } : outcome;
	});
}

async function reviewRow(
	options: StepReviewOptions,
	test: StepCase,
	index: number,
	outcome: Reviewed
): Promise<Candidate | undefined> {
	const step = 'review-' + (index + 1);
	let failed: { body: string; diagnostic: string } | undefined;
	for (let attempt = 1; attempt <= 2; attempt++) {
		const prompt = reviewPrompt(options.rows[index], test, options.top, outcome.body, failed);
		const reply = await askStep(
			options.ask,
			options.signal,
			{ step, attempt, prompt },
			reviewReply
		);
		if ('problem' in reply) return;
		const { verdict, reason, imports, body } = reply.data;
		const unchanged = verdict === 'proven' || !body.trim() || body.trim() === outcome.body.trim();
		if (unchanged) {
			options.record?.({ event: 'step-review', step, attempt, verdict, changed: false, reason });
			return;
		}
		const diagnostic = await options.check(test, { imports, body }, index);
		options.record?.({
			event: 'step-review',
			step,
			attempt,
			verdict,
			changed: !diagnostic,
			reason
		});
		if (!diagnostic)
			return { imports: [...outcome.imports, ...imports], body: stripObservations(body) };
		failed = { body, diagnostic };
	}
}

/** The review prompt: the row, its passing body and the five ways a passing body proves nothing. */
export function reviewPrompt(
	row: StepRow,
	test: StepCase,
	top: string,
	body: string,
	failed?: { body: string; diagnostic: string }
): string {
	return [
		'STEP: review ONE test body that the script ran and that PASSED: ' + JSON.stringify(test.name),
		'A strict reviewer refuses a body that passes without proving its row. Check these five points against the body and the module source:',
		...points,
		'When all five hold, return verdict "proven", a one-sentence reason, imports [] and body "".',
		'Otherwise return verdict "weak", the failing point in one sentence, and `body`: the complete corrected statements of this test (plus `imports` only for names the file top lacks). The script runs the corrected body and keeps it only when it passes.',
		'Row title: ' + row.title,
		'Arrange: ' + row.arrange,
		'Call: ' + row.call,
		'Assert: ' + row.assert,
		...requirementLines(test.evidence, test.browser),
		...literalLines(row),
		'File top already written:',
		top,
		'Body under review:',
		body,
		...(failed
			? [
					'',
					'Your corrected body was run and DID NOT PASS:',
					failed.body,
					'Exact result from the script:',
					failed.diagnostic,
					'Return the complete corrected body again, or verdict "proven" with body "" to keep the passing one.'
				]
			: [])
	].join('\n');
}
