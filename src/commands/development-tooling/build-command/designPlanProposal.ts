// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import { designRouteChoice } from '../../../utils/agents-providers/designTaskRoute';
import {
	ladderFrom,
	parseTrackerModelSpec
} from '../../../utils/agents-providers/parseTrackerModelSpec';
import { parseTrackerModelStatus } from '../../../utils/agents-providers/parseTrackerModelStatus';
import { structuredDesignCall } from '../../../adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';
const word = z.string().trim().min(1);
const box = z.object({
	left: z.number().int().min(0).max(1000),
	top: z.number().int().min(0).max(1000),
	right: z.number().int().min(0).max(1000),
	bottom: z.number().int().min(0).max(1000)
});
const section = z.object({ name: word, description: word, box });
export const dataStage = z.object({
	data: z.array(z.object({ name: word, description: word, usedBy: z.array(word).min(1) }))
});
export const mainStage = z.object({ sections: z.array(section) });
export const sharedStage = z.object({
	components: z.array(
		section.extend({ cropOf: word, usedBy: z.array(word).min(1), library: z.string() })
	)
});
export interface ProposalInput {
	name: string;
	cwd: string;
	budget: number;
}
type Receipt = {
	stage: string;
	attempt: number;
	model: string;
	effort: string;
	minutes: number;
	costUsd: number;
	usage?: unknown;
};
export function stageSession(input: ProposalInput, run: string) {
	const attempts: Receipt[] = [];
	return { input, run, attempts };
}
type Session = ReturnType<typeof stageSession>;

type Step<T extends z.ZodType> = { stage: string; schema: T; prompt: string; images: Buffer[] };
async function routeFor(name: string) {
	const status = await readFile(join(homedir(), 'coding/model-status.md'), 'utf8').catch(
		(error: unknown) => {
			if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return '';
			throw error;
		}
	);
	return designRouteChoice(
		{ title: name, notes: 'design-tier: variant' },
		parseTrackerModelStatus(status)
	);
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
	console.error('Plan model: ' + stage + ' ' + selected.model + ' (' + selected.effort + ')');
	const result = await structuredDesignCall(input.cwd, {
		...selected,
		budget,
		schema,
		images,
		prompt,
		signal: AbortSignal.timeout(360000)
	});
	const receipt = {
		stage,
		attempt,
		model: result.model,
		effort: selected.effort,
		costUsd: result.costUsd,
		minutes: (performance.now() - started) / 60000,
		usage: result.usage
	};
	attempts.push(receipt);
	console.error('Plan model receipt: ' + JSON.stringify(receipt));
	return { result, receipt };
}
export async function proposeDesignPlan<T extends z.ZodType>(
	session: Session,
	step: Step<T>,
	score: (result: z.output<T>) => void
) {
	const route = await routeFor(session.input.name);
	const { stage, schema } = step;
	let feedback = '';
	for (const [i, spec] of [route.spec, ...route.retry].entries()) {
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
			score(accepted);
		} catch (error) {
			if (!(error instanceof z.ZodError || error instanceof ExpectedCliError)) throw error;
			feedback = '\nCorrect the measured validation failure: ' + error.message;
			await writeFile(
				file,
				JSON.stringify(
					{ inputs, measurement: receipt, output: result.data, validation: feedback.trim() },
					null,
					2
				) + '\n'
			);
			if (i === route.retry.length) throw error;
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
