// @harness-uid u_kw7hf3onif
import type { ProposalInput, Receipt, Session, Step } from './designPlanProposal.types';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import { commandModelRoute } from './commandModelRoute';
import { planAdmissionWaitMs, planCallLimits, withCallDeadline } from './planCallDeadline';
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
/** How many tries Haiku max receives per plan step; try 2 gets the measured validation failure. */
const maxPlanTries = 2;

async function measuredCall(
	session: Session,
	step: Step<z.ZodType>,
	at: { attempt: number; try: number }
) {
	const { input, attempts } = session;
	const { stage, schema, images, prompt } = step;
	const budget = input.budget - attempts.reduce((sum, r) => sum + r.costUsd, 0);
	if (budget <= 0) throw new ExpectedCliError('Page planning budget exhausted before ' + stage);

	const selected = commandModelRoute();
	const started = performance.now();
	if (input.verbose)
		console.error('Plan model: ' + stage + ' ' + selected.model + ' (' + selected.effort + ')');
	const request = { ...selected, budget, schema, images, prompt };
	let queuedMinutes: number | undefined;
	const result = input.replies
		? await replayReply(input.replies, step, at.attempt)
		: await withCallDeadline(
				(signal, start) =>
					structuredDesignCall(input.cwd, {
						...request,
						signal,
						waitTimeoutMs: planAdmissionWaitMs,
						onAdmitted: (queuedMs) => {
							queuedMinutes = queuedMs / 60000;
							start();
						}
					}),
				{ stage, run: session.run, ...planCallLimits(), report: (line) => console.error(line) }
			);
	const receipt = {
		stage,
		attempt: at.attempt,
		try: at.try,
		routingRow: (input.replies ? 'MOCK replay' : 'fixed command route') + ' / ' + selected.model,
		model: result.model,
		effort: selected.effort,
		costUsd: result.costUsd,
		minutes: (performance.now() - started) / 60000,
		...(queuedMinutes !== undefined ? { queuedMinutes } : {}),
		usage: result.usage
	};
	attempts.push(receipt);
	if (input.verbose) console.error('Plan model receipt: ' + JSON.stringify(receipt));
	return { result, receipt };
}
function failureFeedback(stage: string, message: string, data: unknown) {
	const note = '\nCorrect the measured validation failure: ' + message;
	if (stage !== 'shared' && !/^shared-part-\d+$/.test(stage)) return note;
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
	at: { attempt: number; try: number; last: boolean },
	score: (result: z.output<T>, last: boolean) => void
): Promise<{ accepted: z.output<T> } | { feedback: string }> {
	const { stage, schema } = step;
	const { result, receipt } = await measuredCall(session, step, {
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
	let feedback = '';
	for (let attempt = 1; attempt <= maxPlanTries; attempt++) {
		const last = attempt === maxPlanTries;
		const asked = { ...step, prompt: step.prompt + feedback };
		const outcome = await runPlanTry(session, asked, { attempt, try: attempt, last }, score);
		if ('accepted' in outcome) return outcome.accepted;
		feedback = outcome.feedback;
	}
	throw new ExpectedCliError('No validated model result for ' + step.stage);
}
export type { ProposalInput } from './designPlanProposal.types';
