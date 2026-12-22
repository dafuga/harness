import { z } from 'zod';
import type { RefineScore } from './refineRun.types';

const scoreSchema: z.ZodType<RefineScore> = z.object({
	part: z.string(),
	state: z.string(),
	viewport: z.string(),
	match: z.number().nullable(),
	target: z.number(),
	passed: z.boolean(),
	error: z.string().nullable()
});
const entrySchema = z.looseObject({
	round: z.number(),
	kept: z.boolean(),
	average: z.number(),
	parts: z.array(z.string())
});

/** @pure The scores alone, without pictures and boxes. */
export const scoresOf = (cases: readonly unknown[] = []) =>
	cases.flatMap((entry) => scoreSchema.safeParse(entry).data ?? []);

const rounds = (history: readonly unknown[]) =>
	history.flatMap((entry) => entrySchema.safeParse(entry).data ?? []);

/** @pure Parts that a kept round changed. */
export const changedParts = (history: readonly unknown[]) => [
	...new Set(rounds(history).flatMap(({ round, kept, parts }) => (round && kept ? parts : [])))
];

/** @pure The mean over all pictures; one without a score counts as nothing. */
function mean(rows: readonly { average: number; count: number }[]) {
	const count = rows.reduce((sum, row) => sum + row.count, 0);
	const total = rows.reduce((sum, row) => sum + row.average * row.count, 0);
	return count ? Math.round((total / count) * 100) / 100 : 0;
}

/**
 * @pure One history for waves that were each measured alone. Its first and last entries are the
 * mean over all pictures, because the mean of one wave says nothing about another.
 */
export function joinHistories(
	waves: readonly { history: readonly unknown[]; cases: readonly unknown[] }[]
) {
	const counted = waves.map(({ history, cases }) => {
		const kept = rounds(history).filter((entry) => entry.kept);
		return { first: kept[0]?.average ?? 0, last: kept.at(-1)?.average ?? 0, count: cases.length };
	});
	const parts = [...new Set(waves.flatMap(({ history }) => rounds(history)[0]?.parts ?? []))];
	const entry = (average: number) => ({
		...{ round: 0, kind: 'measure', kept: true, gain: 0, average, shortfall: 0 },
		...{ parts, edits: [], skipped: [] }
	});
	return [
		entry(mean(counted.map(({ first, count }) => ({ average: first, count })))),
		...waves.flatMap(({ history }) => history).filter((row) => rounds([row])[0]?.round !== 0),
		entry(mean(counted.map(({ last, count }) => ({ average: last, count }))))
	];
}
