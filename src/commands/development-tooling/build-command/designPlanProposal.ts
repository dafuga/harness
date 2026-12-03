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
import { planAdmissionWaitMs, planCallLimits, withCallDeadline } from './planCallDeadline';
import { structuredDesignCall } from '../../../adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';
const word = z.string().trim().min(1);
const section = z.strictObject({ name: word, description: word });
export const dataStage = z.object({
	data: z.array(z.object({ name: word, description: word, usedBy: z.array(word).min(1) }))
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
async function planningRungs() {
	const path = process.env.HARNESS_MODEL_STATUS_FILE ?? join(homedir(), 'coding/model-status.md');
	const status = await readFile(path, 'utf8').catch(() => {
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

async function measuredCall(
	session: Session,
	step: Step<z.ZodType>,
	spec: string,
	attempt: number
) {
	const { input, attempts } = session;
	const { stage, schema, images, prompt } = step;
	const budget = input.budget - attempts.reduce((sum, r) => sum + r.costUsd, 0);
	if (budget <= 0) throw new ExpectedCliError('Page planning budget exhausted before ' + stage);

	const selected = parseTrackerModelSpec(spec, ladderFrom());
	const started = performance.now();
	if (input.verbose)
		console.error('Plan model: ' + stage + ' ' + selected.model + ' (' + selected.effort + ')');
	const request = { ...selected, budget, schema, images, prompt };
	// The deadline counts from admission: on a loaded host a call waits for its reservation, it does not fail.
	const admission = (admitted: () => void) => ({ admitted, waitTimeoutMs: planAdmissionWaitMs });
	const result = await withCallDeadline(
		(signal, admitted) =>
			structuredDesignCall(input.cwd, { ...request, signal, admission: admission(admitted) }),
		{ stage, run: session.run, ...planCallLimits(), report: (line) => console.error(line) }
	);
	const receipt = {
		stage,
		attempt,
		routingRow: 'model-status.md PLAN STEPS / ' + spec,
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
export async function proposeDesignPlan<T extends z.ZodType>(
	session: Session,
	step: Step<T>,
	score: (result: z.output<T>, last: boolean) => void
) {
	const rungs = (await planningRungs()).slice(step.rung ?? 0);
	const { stage, schema } = step;
	let feedback = '';
	for (const [i, spec] of rungs.entries()) {
		const { result, receipt } = await measuredCall(
			session,
			{ ...step, prompt: step.prompt + feedback },
			spec,
			i + 1
		);
		const file = join(session.run, 'step-' + stage + '-' + (i + 1) + '.json');
		const inputs = {
			prompt: step.prompt + feedback,
			images: step.images.map((image) => createHash('sha256').update(image).digest('hex'))
		};
		let accepted;
		try {
			accepted = schema.parse(result.data);
			score(accepted, i === rungs.length - 1);
		} catch (error) {
			if (!(error instanceof z.ZodError || error instanceof ExpectedCliError)) throw error;
			feedback = '\nCorrect the measured validation failure: ' + error.message;
			if (stage === 'shared')
				feedback +=
					'\nPrior shared proposal: ' +
					JSON.stringify(result.data) +
					'\nRetain all visually supported parts. Repair the invalid ownership or library fields; do not shorten the inventory to avoid validation.';
			await writeFile(
				file,
				JSON.stringify(
					{ inputs, measurement: receipt, output: result.data, validation: feedback.trim() },
					null,
					2
				) + '\n'
			);
			if (i === rungs.length - 1) throw error;
			continue;
		}
		await writeFile(
			file,
			JSON.stringify(
				{ inputs, measurement: receipt, output: accepted, validation: 'passed' },
				null,
				2
			) + '\n'
		);
		return accepted;
	}
	throw new ExpectedCliError('No validated model result for ' + stage);
}
export type { ProposalInput } from './designPlanProposal.types';
