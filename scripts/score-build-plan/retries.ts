// @harness-uid u_rykulxb5b3
import { z } from 'zod';
import { modelStep, type ModelStep } from './callReport';
import type { Page } from './inputs';

const selection = z.object({
	name: z.string(),
	status: z.enum(['build', 'adapt', 'reuse']),
	unit: z.string().optional(),
	existing: z.string().optional()
});
const finalProposal = z.object({
	proposal: z.object({
		data: z.array(selection),
		parts: z.array(selection)
	})
});
const rejected = z.object({ measurement: modelStep, output: z.unknown(), validation: z.string() });

function checkRetryMeasurement(detail: z.infer<typeof rejected>, step: ModelStep) {
	for (const key of ['stage', 'attempt', 'model', 'effort', 'minutes', 'costUsd'] as const)
		if (detail.measurement[key] !== step[key])
			throw new TypeError('Retry receipt differs from generator run: ' + key);
	if (detail.validation === 'passed')
		throw new TypeError('Unexpected passing receipt for retried step');
}

/** Resolve an earlier call against the same run's final bindings. Catalog indices are local to a run. */
export function withRetry(step: ModelStep, raw: unknown, run: unknown, page: Page): ModelStep {
	const detail = rejected.parse(raw);
	checkRetryMeasurement(detail, step);
	const kind = step.stage === 'data' ? 'data' : 'parts';
	const binding = step.stage === 'data' ? 'unit' : 'existing';
	const final = finalProposal.parse(run).proposal[kind];
	const inventory = page[kind];
	const parsed = z.object({ [kind]: z.array(selection) }).safeParse(detail.output);
	const outcome = { ...step, retried: true, validation: detail.validation };
	if (!parsed.success) return { ...outcome, unavailable: 'Invalid selection format' };
	const units = [];
	for (const row of parsed.data[kind]) {
		const bound = final.filter((p) =>
			row[binding] ? p[binding] === row[binding] : p.name === row.name
		);
		const matches = inventory.filter((p) => bound.length === 1 && p.name === bound[0].name);
		if (matches.length !== 1)
			return { ...outcome, unavailable: 'Unresolved selection: ' + row.name };
		units.push({ id: matches[0].id, status: row.status });
	}
	if (new Set(units.map((u) => u.id)).size !== units.length)
		return { ...outcome, unavailable: 'Duplicate selection' };
	return { ...outcome, units };
}
