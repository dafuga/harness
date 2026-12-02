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
import { referenceArtboard } from './designReferenceArtboards';
import type { ReferenceLayout } from './designReferenceArtboards.types';
import type {
	DrawAttempt,
	DrawCheck,
	DrawnArtboard,
	DrawSession,
	DrawStep,
	ReferenceRung
} from './designReferenceDrawing.types';

export const referenceRungs: readonly ReferenceRung[] = ['haiku', 'sonnet', 'opus'];
/**
 * The first model per layout. Haiku starts a layout once its drawings pass the same checks as
 * Sonnet's on every measured page: on 2 Dec 2026 it did for phone (5 of 5), not desktop (4 of 5).
 */
export const referenceStartRung: Record<ReferenceLayout, ReferenceRung> = {
	desktop: 'sonnet',
	phone: 'haiku'
};
const callMs = 480_000;

/** The rungs a layout may use, from the asked or default first model upwards. */
export function rungsFrom(model: string | undefined, layout: ReferenceLayout) {
	const first = referenceRungs.indexOf((model ?? referenceStartRung[layout]) as ReferenceRung);
	if (first < 0) throw new ExpectedCliError('--model takes haiku, sonnet or opus.');
	return referenceRungs.slice(first);
}

/** Draw one layout, climbing a rung when a call fails or its artboard fails a measured check. */
export async function drawArtboard(session: DrawSession, step: DrawStep, check: DrawCheck) {
	const failures: string[] = [];
	let feedback = '';
	for (const [i, rung] of rungsFrom(session.model, step.layout).entries()) {
		const asked = { ...step, prompt: step.prompt + feedback };
		const { receipt, data } = await measuredDraw(session, asked, rung, i + 1);
		const drawn =
			receipt.outcome === 'call failed'
				? undefined
				: await checked(data, (made) => check(made, i + 1));
		if (drawn?.failure) {
			receipt.outcome = 'check failed';
			receipt.reason = drawn.failure;
			feedback = '\nCorrect the measured validation failure: ' + drawn.failure;
		}
		session.attempts.push(receipt);
		console.error('Design model receipt: ' + JSON.stringify(receipt));
		await writeFile(
			join(session.run, 'step-' + step.layout + '-' + (i + 1) + '.json'),
			JSON.stringify({ inputs: inputsOf(asked), measurement: receipt, output: data }, null, 2) +
				'\n'
		);
		if (drawn?.artboard) return drawn.artboard;
		failures.push(receipt.model + ': ' + receipt.reason);
	}
	throw new ExpectedCliError(step.layout + ' artboard: no model passed. ' + failures.join(' | '));
}

const inputsOf = (step: DrawStep) => ({
	prompt: step.prompt,
	images: step.images.map((image) => createHash('sha256').update(image).digest('hex'))
});

async function checked(data: unknown, check: (drawn: DrawnArtboard) => void | Promise<void>) {
	try {
		const artboard = referenceArtboard.parse(data);
		await check(artboard);
		return { artboard };
	} catch (error) {
		if (!(error instanceof z.ZodError || error instanceof ExpectedCliError)) throw error;
		return { failure: error.message };
	}
}

/** One model call with its receipt. A call that stops early reports no cost, so none is counted. */
async function measuredDraw(session: DrawSession, step: DrawStep, rung: ReferenceRung, n: number) {
	const budget = session.budget - session.attempts.reduce((sum, a) => sum + a.costUsd, 0);
	if (budget <= 0)
		throw new ExpectedCliError('Design budget exhausted before the ' + step.layout + ' artboard.');
	const selected = parseTrackerModelSpec(rung, ladderFrom());
	const started = performance.now();
	console.error(
		'Design model: ' + step.layout + ' ' + selected.model + ' (' + selected.effort + ')'
	);
	const receipt: DrawAttempt = {
		stage: step.layout,
		attempt: n,
		model: selected.model,
		effort: selected.effort,
		minutes: 0,
		costUsd: 0,
		outcome: 'passed'
	};
	let data: unknown;
	try {
		const result = await structuredDesignCall(session.cwd, {
			...selected,
			budget,
			schema: referenceArtboard,
			images: step.images,
			prompt: step.prompt,
			signal: AbortSignal.timeout(callMs)
		});
		Object.assign(receipt, { costUsd: result.costUsd, usage: result.usage });
		data = result.data;
	} catch (error) {
		receipt.outcome = 'call failed';
		receipt.reason = error instanceof Error ? error.message : String(error);
	}
	receipt.minutes = (performance.now() - started) / 60000;
	return { receipt, data };
}
