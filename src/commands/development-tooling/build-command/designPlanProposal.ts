// @harness-uid u_kw7hf3onif
import type { ProposalInput, Receipt, Session, Step } from './designPlanProposal.types';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import {
	ladderFrom,
	parseTrackerModelSpec
} from '../../../utils/agents-providers/parseTrackerModelSpec';
import { planCallLimits, withCallDeadline } from './planCallDeadline';
import { structuredDesignCall } from '../../../adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';
import { replayReply } from './planReplay';
const word = z.string().trim().min(1);
const section = z.strictObject({ name: word, description: word });
export const dataStage = z.object({
	data: z.array(
		z.object({
			name: word,
			description: word,
			usedBy: z.array(word).min(1),
			repoPath: z.string().optional(),
			status: z.enum(['exists', 'new', 'changes']).optional()
		})
	)
});
export const mainStage = z.object({ sections: z.array(section) });
export const sharedStage = z.object({
	components: z.array(
		section.extend({
			usedBy: z.array(word).min(1),
			decision: z.enum(['reuse', 'adapt', 'new']),
			library: z.string()
		})
	)
});
export function stageSession(input: ProposalInput, run: string) {
	const attempts: Receipt[] = [];
	return { input, run, attempts };
}
/** The ladder a MOCK plan names on a host without the model table: it replays, so it calls none. */
const mockRungs = ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'];
async function planningRungs(mock: boolean) {
	const path = process.env.HARNESS_MODEL_STATUS_FILE ?? join(homedir(), 'coding/model-status.md');
	const status = await readFile(path, 'utf8').catch(() => {
		if (mock) return '### PLAN STEPS\n' + mockRungs.join(' ');
		throw new ExpectedCliError('Missing planning model table: ' + path);
	});
	const row = /^#{1,4}[ \t]+PLAN STEPS[^\n]*\r?\n([^\n]+)/im.exec(status)?.[1];
	const specs = row?.match(/claude-(?:haiku|sonnet|opus)-[0-9-]+/g) ?? [];
	if (specs.map((s) => s.split('-')[1]).join(',') !== 'haiku,sonnet,opus')
		throw new ExpectedCliError(
			'Invalid PLAN STEPS row in ' + path + '; expected Haiku, Sonnet, Opus.'
		);
	return specs;
}

/** How many tries each model rung receives before escalating; try 2 gets the measured validation failure. */
const rungTries = 2;

async function measuredCall(
	session: Session,
	step: Step<z.ZodType>,
	spec: string,
	at: { attempt: number; try: number }
) {
	const { input, attempts } = session;
	const { stage, schema, images, prompt } = step;
	const budget = input.budget - attempts.reduce((sum, r) => sum + r.costUsd, 0);
	if (budget <= 0) throw new ExpectedCliError('Page planning budget exhausted before ' + stage);

	const parsed = parseTrackerModelSpec(spec, ladderFrom());
	const selected = /haiku/i.test(parsed.model) ? { ...parsed, effort: 'max' } : parsed;
	const started = performance.now();
	if (input.verbose)
		console.error('Plan model: ' + stage + ' ' + selected.model + ' (' + selected.effort + ')');
	const request = { ...selected, budget, schema, images, prompt };
	const result = input.replies
		? await replayReply(input.replies, step, at.attempt)
		: await withCallDeadline(
				(signal, start) => {
					start();
					return structuredDesignCall(input.cwd, { ...request, signal });
				},
				{ stage, run: session.run, ...planCallLimits(), report: (line) => console.error(line) }
			);
	const receipt = {
		stage,
		attempt: at.attempt,
		try: at.try,
		routingRow: (input.replies ? 'MOCK replay' : 'model-status.md PLAN STEPS') + ' / ' + spec,
		model: result.model,
		effort: selected.effort,
		costUsd: result.costUsd,
		minutes: (performance.now() - started) / 60000,
		usage: result.usage
	};
	attempts.push(receipt);
	if (input.verbose) console.error('Plan model receipt: ' + JSON.stringify(receipt));
	return { result, receipt };
}
function failureFeedback(stage: string, message: string, data: unknown) {
	const note = '\nCorrect the measured validation failure: ' + message;
	if (stage !== 'shared') return note;
	return (
		note +
		'\nPrior shared proposal: ' +
		JSON.stringify(data) +
		'\nRetain all visually supported parts. Repair the invalid ownership or library fields; do not shorten the inventory to avoid validation.'
	);
}
async function runPlanTry<T extends z.ZodType>(
	session: Session,
	step: Step<T>,
	at: { spec: string; attempt: number; try: number; last: boolean },
	score: (result: z.output<T>, last: boolean) => void
): Promise<{ accepted: z.output<T> } | { feedback: string }> {
	const { stage, schema } = step;
	const { result, receipt } = await measuredCall(session, step, at.spec, {
		attempt: at.attempt,
		try: at.try
	});
	const file = join(session.run, 'step-' + stage + '-' + at.attempt + '.json');
	const inputs = {
		prompt: step.prompt,
		images: step.images.map((image) => createHash('sha256').update(image).digest('hex'))
	};
	try {
		const accepted = schema.parse(result.data);
		score(accepted, at.last);
		const record = { inputs, measurement: receipt, output: accepted, validation: 'passed' };
		await writeFile(file, JSON.stringify(record, null, 2) + '\n');
		return { accepted };
	} catch (error) {
		if (!(error instanceof z.ZodError || error instanceof ExpectedCliError)) throw error;
		const feedback = failureFeedback(stage, error.message, result.data);
		const record = {
			inputs,
			measurement: receipt,
			output: result.data,
			validation: feedback.trim()
		};
		await writeFile(file, JSON.stringify(record, null, 2) + '\n');
		if (at.last) throw error;
		return { feedback };
	}
}
export async function proposeDesignPlan<T extends z.ZodType>(
	session: Session,
	step: Step<T>,
	score: (result: z.output<T>, last: boolean) => void
) {
	const rungs = (await planningRungs(session.input.replies !== undefined)).slice(step.rung ?? 0);
	let feedback = '';
	let attempt = 0;
	for (const [i, spec] of rungs.entries()) {
		for (let nth = 1; nth <= rungTries; nth++) {
			attempt++;
			const last = i === rungs.length - 1 && nth === rungTries;
			const asked = { ...step, prompt: step.prompt + feedback };
			const outcome = await runPlanTry(session, asked, { spec, attempt, try: nth, last }, score);
			if ('accepted' in outcome) return outcome.accepted;
			feedback = outcome.feedback;
		}
	}
	throw new ExpectedCliError('No validated model result for ' + step.stage);
}
export type { ProposalInput } from './designPlanProposal.types';
