// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { measuredCall, spentUsd } from './designMeasuredCall';
import { referenceArtboard } from './designReferenceArtboards';
import type {
	Checked,
	DrawAttempt,
	DrawCheck,
	DrawHalt,
	DrawSession,
	DrawStep,
	DrawTry,
	ReferenceRung,
	ReferenceStage
} from './designReferenceDrawing.types';

export const referenceRungs: readonly ReferenceRung[] = ['haiku', 'sonnet', 'opus'];
/**
 * The first model per stage; --model overrides it. A model that fails twice climbs a rung, so a
 * cheaper first model costs two cheap attempts on the stages it cannot do. A call that never
 * started says nothing about its model: it ends the run instead.
 */
export const referenceStartRung: Record<ReferenceStage, ReferenceRung> = {
	content: 'haiku',
	desktop: 'sonnet',
	phone: 'haiku'
};
/** How often one model is asked before the next; a try after a failed check is told the failure. */
export const rungTries = 2;

/** The rungs a stage may use, from the asked or default first model upwards. */
export function rungsFrom(model: string | undefined, stage: ReferenceStage) {
	const first = referenceRungs.indexOf((model ?? referenceStartRung[stage]) as ReferenceRung);
	if (first < 0) throw new ExpectedCliError('--model takes haiku, sonnet or opus.');
	return referenceRungs.slice(first);
}

const named = (stage: ReferenceStage) =>
	stage === 'content' ? 'content inventory' : stage + ' artboard';

/** Draw one layout: a failed call or measured check is tried again, then climbs a rung. */
export const drawArtboard = (
	session: DrawSession,
	step: Omit<DrawStep, 'schema'>,
	check: DrawCheck
) => climb(session, { ...step, schema: referenceArtboard }, check);

/**
 * Ask for one answer. A model whose call fails or whose answer fails a measured check is asked
 * once more, told that failure; a second failure climbs a rung, which is told it too.
 */
export async function climb<T>(
	session: DrawSession,
	step: DrawStep<T>,
	check: (made: T, attempt: number) => Checked | Promise<Checked>
): Promise<T> {
	const failures: string[] = [];
	let feedback = '';
	let attempt = 0;
	for (const rung of rungsFrom(session.model, step.stage))
		for (let nth = 1; nth <= rungTries; nth++) {
			const asked = { ...step, prompt: step.prompt + feedback };
			const made = await oneTry(session, asked, { rung, attempt: ++attempt, try: nth }, check);
			if ('answer' in made) return made.answer;
			if (made.measured)
				feedback = '\nCorrect the measured validation failure: ' + made.receipt.reason;
			failures.push(made.receipt.model + ': ' + made.receipt.reason);
		}
	throw new ExpectedCliError(named(step.stage) + ': no model passed. ' + failures.join(' | '));
}

/** Update the receipt with any validation or review outcome. */
function recordOutcome<T>(
	receipt: DrawAttempt,
	made: { answer: T } | { failure: string } | DrawHalt | undefined
) {
	if (!made || 'answer' in made) return;
	receipt.outcome = 'failure' in made ? 'check failed' : 'not reviewed';
	receipt.reason = 'failure' in made ? made.failure : made.blocked;
}

/**
 * One call and its check, kept as a receipt and a step file whatever the outcome. A call that
 * never started, or a drawing whose review could not be made, ends the run after its receipt.
 */
async function oneTry<T>(
	session: DrawSession,
	asked: DrawStep<T>,
	at: DrawTry,
	check: (made: T, attempt: number) => Checked | Promise<Checked>
): Promise<{ answer: T } | { receipt: DrawAttempt; measured: boolean }> {
	const { receipt, data } = await measuredDraw(session, asked, at);
	const made =
		receipt.outcome === 'passed'
			? await checked(asked.schema, data, (answer) => check(answer, at.attempt))
			: undefined;
	recordOutcome(receipt, made);
	session.attempts.push(receipt);
	console.error('Design model receipt: ' + JSON.stringify(receipt));
	await writeFile(
		join(session.run, 'step-' + asked.stage + '-' + at.attempt + '.json'),
		JSON.stringify({ inputs: inputsOf(asked), measurement: receipt, output: data }, null, 2) + '\n'
	);
	if (made && 'answer' in made) return made;
	if (receipt.outcome === 'not started')
		throw new ExpectedCliError(
			named(asked.stage) + ': the model call never started. ' + receipt.reason
		);
	if (made && 'blocked' in made) throw new ExpectedCliError(made.blocked);
	return { receipt, measured: Boolean(made) };
}

const inputsOf = (step: Pick<DrawStep, 'prompt' | 'images'>) => ({
	prompt: step.prompt,
	images: step.images.map((image) => createHash('sha256').update(image).digest('hex'))
});

async function checked<T>(
	schema: z.ZodType<T>,
	data: unknown,
	check: (made: T) => Checked | Promise<Checked>
): Promise<{ answer: T } | { failure: string } | DrawHalt> {
	try {
		const answer = schema.parse(data);
		const halt = await check(answer);
		return halt ?? { answer };
	} catch (error) {
		if (!(error instanceof z.ZodError || error instanceof ExpectedCliError)) throw error;
		return { failure: error.message };
	}
}

/** One model call with its receipt; refused when the drawings and reviews so far used the budget. */
async function measuredDraw<T>(session: DrawSession, step: DrawStep<T>, at: DrawTry) {
	if (session.budget - spentUsd(session) <= 0)
		throw new ExpectedCliError('Design budget exhausted before the ' + named(step.stage) + '.');
	const { call, data } = await measuredCall(session, at.rung, {
		...step,
		label: 'Design model: ' + step.stage
	});
	const receipt: DrawAttempt = { stage: step.stage, attempt: at.attempt, try: at.try, ...call };
	return { receipt, data };
}
