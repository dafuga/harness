// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import {
	ladderFrom,
	parseTrackerModelSpec
} from '../../../utils/agents-providers/parseTrackerModelSpec';
import { structuredDesignCall } from '../../../adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';
import { parsePositiveIntegerEnvironmentValue } from '../../../adapters/agents-providers/module-task-runner-adapter/taskProcess';
import { referenceArtboard } from './designReferenceArtboards';
import type {
	DesignAnswer,
	DrawAttempt,
	DrawCheck,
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
/** The limit of one model call: eight minutes, or HARNESS_DESIGN_CALL_MS milliseconds. */
const callMs = () =>
	parsePositiveIntegerEnvironmentValue(process.env.HARNESS_DESIGN_CALL_MS, 480_000);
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
	check: (made: T, attempt: number) => void | Promise<void>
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

/** One call and its check, kept as a receipt and a step file whatever the outcome. */
async function oneTry<T>(
	session: DrawSession,
	asked: DrawStep<T>,
	at: DrawTry,
	check: (made: T, attempt: number) => void | Promise<void>
): Promise<{ answer: T } | { receipt: DrawAttempt; measured: boolean }> {
	const { receipt, data } = await measuredDraw(session, asked, at);
	const made =
		receipt.outcome === 'passed'
			? await checked(asked.schema, data, (answer) => check(answer, at.attempt))
			: undefined;
	if (made && 'failure' in made) {
		receipt.outcome = 'check failed';
		receipt.reason = made.failure;
	}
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
	return { receipt, measured: Boolean(made) };
}

const inputsOf = (step: Pick<DrawStep, 'prompt' | 'images'>) => ({
	prompt: step.prompt,
	images: step.images.map((image) => createHash('sha256').update(image).digest('hex'))
});

async function checked<T>(
	schema: z.ZodType<T>,
	data: unknown,
	check: (made: T) => void | Promise<void>
): Promise<{ answer: T } | { failure: string }> {
	try {
		const answer = schema.parse(data);
		await check(answer);
		return { answer };
	} catch (error) {
		if (!(error instanceof z.ZodError || error instanceof ExpectedCliError)) throw error;
		return { failure: error.message };
	}
}

/**
 * One model call with its receipt. A call that stops early reports no cost, so none is counted.
 * The call limit starts when the model does: the wait for a resource reservation is not counted.
 */
async function measuredDraw<T>(session: DrawSession, step: DrawStep<T>, at: DrawTry) {
	const budget = session.budget - session.attempts.reduce((sum, a) => sum + a.costUsd, 0);
	if (budget <= 0)
		throw new ExpectedCliError('Design budget exhausted before the ' + named(step.stage) + '.');
	const selected = parseTrackerModelSpec(at.rung, ladderFrom());
	const started = performance.now();
	console.error(
		'Design model: ' + step.stage + ' ' + selected.model + ' (' + selected.effort + ')'
	);
	const receipt: DrawAttempt = {
		stage: step.stage,
		attempt: at.attempt,
		try: at.try,
		model: selected.model,
		effort: selected.effort,
		minutes: 0,
		costUsd: 0,
		outcome: 'passed'
	};
	let data: unknown;
	try {
		const result: DesignAnswer = await (session.call ?? structuredDesignCall)(session.cwd, {
			...selected,
			budget,
			schema: step.schema,
			images: step.images,
			prompt: step.prompt,
			limitMs: callMs(),
			onAdmitted: (queuedMs) => (receipt.queuedMinutes = queuedMs / 60000)
		});
		Object.assign(receipt, { costUsd: result.costUsd, usage: result.usage });
		data = result.data;
	} catch (error) {
		receipt.outcome = receipt.queuedMinutes === undefined ? 'not started' : 'call failed';
		receipt.reason = error instanceof Error ? error.message : String(error);
	}
	receipt.minutes = (performance.now() - started) / 60000;
	return { receipt, data };
}
