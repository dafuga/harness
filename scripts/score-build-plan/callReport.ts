import { z } from 'zod';
import type { comparePlans } from './compare';
import { scoreSelections } from './stages';

export const modelStep = z.object({
	stage: z.enum(['data', 'main', 'shared']),
	model: z.string().min(1),
	effort: z.string().optional(),
	minutes: z.number().nonnegative(),
	costUsd: z.number().nonnegative(),
	units: z.array(
		z.object({
			id: z.string().min(1),
			status: z.enum(['build', 'adapt', 'reuse', 'planned reuse'])
		})
	)
});
export type ModelStep = z.infer<typeof modelStep>;

export function callReport(score: ReturnType<typeof comparePlans>, steps: ModelStep[]) {
	const rows: string[][] = [],
		differences: string[][] = [];
	for (const step of steps) {
		const result = scoreSelections(score, step.stage, step.units);
		rows.push([
			step.stage,
			[step.model, step.effort].filter(Boolean).join(' '),
			step.minutes.toFixed(3),
			step.costUsd.toFixed(6),
			String(result.found),
			String(result.missed.length),
			String(result.extra.length),
			result.found ? result.agree + '/' + result.found : '—'
		]);
		for (const kind of ['missed', 'extra'] as const)
			for (const id of result[kind]) differences.push([step.stage, kind, id]);
	}
	return { rows, differences };
}
