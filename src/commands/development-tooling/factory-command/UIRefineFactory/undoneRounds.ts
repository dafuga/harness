import { z } from 'zod';

const caseSchema = z.looseObject({
	id: z.string(),
	match: z.number().nullable(),
	target: z.number(),
	passed: z.boolean()
});
const editSchema = z.looseObject({
	condition: z.string().optional(),
	selector: z.string().optional(),
	property: z.string().optional(),
	after: z.string()
});
type Case = z.infer<typeof caseSchema>;
const casesOf = (value: unknown) =>
	(z.looseObject({ cases: z.array(z.unknown()) }).safeParse(value).data?.cases ?? []).flatMap(
		(entry) => caseSchema.safeParse(entry).data ?? []
	);
const change = (from: Case, to: Case) =>
	`${to.id} ${from.match ?? 'none'} -> ${to.match ?? 'none'}`;

function editText(value: unknown) {
	const { data } = editSchema.safeParse(value);
	if (!data) return [];
	if (!data.selector) return ['markup: ' + data.after.slice(0, 120)];
	const where = data.condition ? `${data.selector} in ${data.condition}` : data.selector;
	return [`${where} { ${data.property}: ${data.after} }`];
}

/** @pure Why a round was undone, in words the next model call can use. */
export function undoneRound(round: number, outputs: Record<string, unknown>, best: unknown) {
	const kept = z.looseObject({ kept: z.boolean() }).safeParse(outputs['round-result']).data?.kept;
	const edits = z.looseObject({ edits: z.array(z.unknown()) }).safeParse(outputs.candidate)
		.data?.edits;
	if (kept !== false || !edits?.length) return undefined;
	const now = new Map(casesOf(outputs.measurements).map((entry) => [entry.id, entry]));
	const pairs = casesOf(best).flatMap((from) => {
		const to = now.get(from.id);
		return to ? [{ from, to, gain: (to.match ?? 0) - (from.match ?? 0) }] : [];
	});
	const list = (rows: typeof pairs) => rows.map(({ from, to }) => change(from, to)).join(', ');
	const lost = pairs.filter(({ from, to }) => from.passed && !to.passed);
	const worse = pairs.filter((row) => row.gain < -0.05 && !lost.includes(row));
	const better = pairs.filter((row) => row.gain > 0.05);
	const lines = [
		`Round ${round} was undone. Its edits: ${edits.flatMap(editText).join('; ')}.`,
		lost.length && `It pushed these under their target: ${list(lost)}.`,
		worse.length && `It made these worse: ${list(worse)}.`,
		better.length && `It made these better: ${list(better)}.`,
		!lost.length && !worse.length && !better.length && 'It changed no score.'
	];
	return lines.filter(Boolean).join(' ');
}

/** @pure The part of the prompt that keeps a model from repeating what did not work. */
export const undoneText = (undone: readonly string[]) =>
	undone.length
		? '\n\nEarlier rounds that were undone, and why. Do not repeat what made a picture worse. An edit that made one screen size better and another worse may come back under a listed condition for that size alone.\n' +
			undone.slice(-4).join('\n')
		: '';
