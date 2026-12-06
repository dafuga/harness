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
	ReferenceRung,
	ReferenceStage
} from './designReferenceDrawing.types';

export class DesignBudgetExceededError extends ExpectedCliError {}
const budgetEpsilon = 1e-9;

export const referenceRungs: readonly ReferenceRung[] = ['haiku', 'antigravity-claude-sonnet-5-5'];
/**
 * The first model per stage; --model overrides it. A failed call or check climbs a rung, so a
 * cheaper first model costs one cheap attempt on the stages it cannot do. A call that never
 * started says nothing about its model: it ends the run instead.
 */
export const referenceStartRung: Record<ReferenceStage, ReferenceRung> = {
	desktop: 'haiku',
	tablet: 'haiku',
	phone: 'haiku',
	review: 'antigravity-claude-sonnet-5-5'
};
/** The limit of one model call: eight minutes, or HARNESS_DESIGN_CALL_MS milliseconds. */
const callMs = () =>
	parsePositiveIntegerEnvironmentValue(process.env.HARNESS_DESIGN_CALL_MS, 480_000);

const modelAliases: Record<string, ReferenceRung> = {
	haiku: 'haiku',
	'claude-haiku-5-5': 'haiku',
	'antigravity-claude-sonnet-5-5': 'antigravity-claude-sonnet-5-5',
	'antigravity-claude-sonnet-5-5:high': 'antigravity-claude-sonnet-5-5',
	agy: 'antigravity-claude-sonnet-5-5',
	sonnet: 'sonnet',
	'claude-sonnet-5-5': 'sonnet'
};

/** Whether `model` asks to start on Haiku (including omitted `--model`). */
export function startsWithHaiku(model: string | undefined): boolean {
	return model === undefined || modelAliases[model.trim().toLowerCase()] === 'haiku';
}

/** The rungs a stage may use, from its first model upwards; the top model gets a second try. */
export function rungsFrom(model: string | undefined, stage: ReferenceStage): ReferenceRung[] {
	const raw =
		model === undefined ? referenceStartRung[stage] : modelAliases[model.trim().toLowerCase()];
	if (!raw)
		throw new ExpectedCliError('--model takes haiku, antigravity-claude-sonnet-5-5, or sonnet.');
	if (raw === 'sonnet') return ['sonnet', 'sonnet'];
	const first = referenceRungs.indexOf(raw);
	const rungs = referenceRungs.slice(first);
	return rungs.length > 1 ? rungs : [...rungs, ...rungs];
}

const named = (stage: ReferenceStage) =>
	stage === 'review' ? 'self-check review' : stage + ' artboard';

/** Draw one layout, climbing a rung when a call fails or its artboard fails a measured check. */
export const drawArtboard = (
	session: DrawSession,
	step: Omit<DrawStep, 'schema'>,
	check: DrawCheck
) => climb(session, { ...step, schema: referenceArtboard }, check);

const stepRungs = <T>(session: DrawSession, step: DrawStep<T>) =>
	rungsFrom(step.model ?? session.model, step.stage);

/** Ask for one answer, climbing a rung when a call fails or the answer fails a measured check. */
export async function climb<T>(
	session: DrawSession,
	step: DrawStep<T>,
	check: (made: T, attempt: number) => void | Promise<void>
): Promise<T> {
	const failures: string[] = [];
	let feedback = '';
	for (const [i, rung] of stepRungs(session, step).entries()) {
		const asked = { ...step, prompt: step.prompt + feedback };
		const { receipt, data, budgetExhausted } = await measuredDraw(session, asked, rung, i + 1);
		const made =
			receipt.outcome === 'passed'
				? await checked(step.schema, data, (answer) => check(answer, i + 1))
				: undefined;
		if (made && 'failure' in made) {
			receipt.outcome = 'check failed';
			receipt.reason = made.failure;
			feedback = '\nCorrect the measured validation failure: ' + made.failure;
		}
		session.attempts.push(receipt);
		console.error('Design model receipt: ' + JSON.stringify(receipt));
		await writeFile(
			join(session.run, 'step-' + session.attempts.length + '-' + step.stage + '.json'),
			JSON.stringify({ inputs: inputsOf(asked), measurement: receipt, output: data }, null, 2) +
				'\n'
		);
		if (budgetExhausted || spentUsd(session) > session.budget + budgetEpsilon)
			throwOverBudget(session, budgetExhausted);
		if (made && 'answer' in made) return made.answer;
		if (receipt.outcome === 'not started')
			throw new ExpectedCliError(
				named(step.stage) + ': the model call never started. ' + receipt.reason
			);
		failures.push(receipt.model + ': ' + receipt.reason);
	}
	throw new ExpectedCliError(named(step.stage) + ': no model passed. ' + failures.join(' | '));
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

const spentUsd = (session: DrawSession) => session.attempts.reduce((sum, a) => sum + a.costUsd, 0);

function throwOverBudget(session: DrawSession, budgetExhausted: boolean): never {
	const spent = spentUsd(session);
	const verb = budgetExhausted && spent <= session.budget + budgetEpsilon ? 'reached' : 'crossed';
	throw new DesignBudgetExceededError(
		`Design budget exhausted: $${spent.toFixed(2)} ${verb} the $${session.budget} per-page cap.`
	);
}

function recordDrawFailure(receipt: DrawAttempt, error: unknown) {
	receipt.outcome = receipt.queuedMinutes === undefined ? 'not started' : 'call failed';
	receipt.reason = error instanceof Error ? error.message : String(error);
	const spend = (error as { costUsd?: unknown } | null)?.costUsd;
	if (typeof spend === 'number' && Number.isFinite(spend)) receipt.costUsd = spend;
	return (
		(error as { budgetExhausted?: unknown } | null)?.budgetExhausted === true ||
		receipt.reason.includes('error_max_budget_usd')
	);
}

/**
 * One model call with its receipt. A call that stops early reports no cost, so none is counted.
 * The call limit starts when the model does: the wait for a resource reservation is not counted.
 */
async function measuredDraw<T>(
	session: DrawSession,
	step: DrawStep<T>,
	rung: ReferenceRung,
	n: number
) {
	const budget = session.budget - spentUsd(session);
	if (budget <= budgetEpsilon)
		throw new DesignBudgetExceededError(
			'Design budget exhausted before the ' + named(step.stage) + '.'
		);
	const parsed = parseTrackerModelSpec(rung, ladderFrom());
	const selected = /haiku/i.test(parsed.model) ? { ...parsed, effort: 'max' } : parsed;
	const started = performance.now();
	console.error(
		'Design model: ' + step.stage + ' ' + selected.model + ' (' + selected.effort + ')'
	);
	const receipt: DrawAttempt = {
		stage: step.stage,
		attempt: n,
		model: selected.model,
		effort: selected.effort,
		minutes: 0,
		costUsd: 0,
		outcome: 'passed'
	};
	let data: unknown;
	let budgetExhausted = false;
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
		budgetExhausted = recordDrawFailure(receipt, error);
	}
	receipt.minutes = (performance.now() - started) / 60000;
	return { receipt, data, budgetExhausted };
}
