import { z } from 'zod';
import type { comparePlans } from './compare';
import type { Row } from './inputs';
import { scoreSelections, type Selection } from './stages';

export const modelStep = z.object({
	stage: z.enum(['data', 'main', 'shared']),
	attempt: z.number().int().positive(),
	model: z.string().min(1),
	effort: z.string().optional(),
	minutes: z.number().nonnegative(),
	costUsd: z.number().nonnegative()
});
const choice = z.object({ name: z.string().min(1), status: z.enum(['build', 'adapt', 'reuse']) });
const proposal = z.object({
	data: z.array(choice),
	parts: z.array(choice.extend({ role: z.enum(['page', 'section', 'shared']) }))
});
type Measurement = z.infer<typeof modelStep>;
export type ModelStep = Measurement & {
	units?: Selection[];
	retried?: boolean;
	validation?: string;
	unavailable?: string;
};

function resolve(rows: z.infer<typeof choice>[], inventory: Row[]) {
	return rows.map(({ name, status }) => {
		const matches = inventory.filter((row) => row.name === name);
		if (matches.length !== 1) throw new Error('Ambiguous or missing model output binding: ' + name);
		return { id: matches[0].id, status };
	});
}

/** A completed run retains the accepted proposal from each stage and timing for every attempt. */
export function recordedSteps(
	measured: Measurement[],
	output: unknown,
	parts: Row[],
	data: Row[]
): ModelStep[] {
	const accepted = proposal.parse(output);
	const attempts = new Map<string, number>();
	for (const step of measured) {
		const expected = (attempts.get(step.stage) ?? 0) + 1;
		if (step.attempt !== expected) throw new Error('Out-of-order attempt for ' + step.stage);
		attempts.set(step.stage, step.attempt);
	}
	if (attempts.size !== 3) throw new Error('Completed staged run is missing a planning step');
	return measured.map((step) => {
		if (attempts.get(step.stage) !== step.attempt) return step;
		const units =
			step.stage === 'data'
				? resolve(accepted.data, data)
				: resolve(
						accepted.parts.filter((p) => (p.role === 'shared') === (step.stage === 'shared')),
						parts
					);
		return { ...step, units };
	});
}

export function callReport(score: ReturnType<typeof comparePlans>, steps: ModelStep[]) {
	const rows: string[][] = [],
		differences: string[][] = [];
	for (const step of steps) {
		const first = [
			step.stage,
			String(step.attempt),
			[step.model, step.effort].filter(Boolean).join(' '),
			step.minutes.toFixed(3),
			step.costUsd.toFixed(6)
		];
		if (!step.units) {
			rows.push([...first, step.unavailable ?? 'retried', '—', '—', '—', '—']);
			continue;
		}
		const result = scoreSelections(score, step.stage, step.units);
		rows.push([
			...first,
			step.retried ? 'retried' : 'accepted',
			String(result.found),
			String(result.missed.length),
			String(result.extra.length),
			result.found ? result.agree + '/' + result.found : '—'
		]);
		for (const kind of ['missed', 'extra'] as const)
			for (const id of result[kind]) differences.push([step.stage + ' #' + step.attempt, kind, id]);
	}
	const headers = [
		'Step',
		'Attempt',
		'Model',
		'Minutes',
		'USD',
		'Outcome',
		'Found',
		'Missed',
		'Extra',
		'Reuse agreement'
	];
	return { headers, rows, differences };
}
