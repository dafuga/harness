// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';

const checked = 'vision-checked crops';
const verdicts = 'crop batch verdicts';
const label = z.string().trim().min(1);
const result = z.enum(['pass', 'fail']);
const input = z.record(label, z.object({ artboardId: label, batchId: label }));

/** Ask for visual observations only. The step retains the actual responsive pictures. */
export function cropReviewFields(crops: unknown) {
	const entries = new Map(Object.entries(input.parse(crops)));
	if (!entries.size) throw new ExpectedCliError('Cannot review an empty crop batch.');
	const batches = new Set([...entries.values()].map((row) => row.batchId));
	const batchId = z.enum([...batches]);
	const row = z.strictObject({
		id: z.enum([...entries.keys()]),
		artboardId: label,
		batchId,
		status: result,
		issues: z.array(label)
	});
	const batch = z.strictObject({ batchId, verdict: result, notes: label });
	const schema = z
		.strictObject({
			[checked]: z.array(row).length(entries.size),
			[verdicts]: z.array(batch).length(batches.size)
		})
		.refine((reply) => {
			const rows = reply[checked];
			if (new Set(rows.map((r) => r.id)).size !== entries.size) return false;
			if (new Set(reply[verdicts].map((r) => r.batchId)).size !== batches.size) return false;
			return rows.every((r) => {
				const source = entries.get(r.id);
				return source?.batchId === r.batchId && source.artboardId === r.artboardId;
			});
		}, 'Review every crop once on its original board and batch, and every batch once.');
	const hint =
		'\nInspect the supplied captures. Return only "vision-checked crops" with one {id,artboardId,batchId,status,issues} per exact crop key and "crop batch verdicts" with one {batchId,verdict,notes} per batch. Use pass or fail, list issues as strings and describe each batch. Do not generate pictures.';
	return { schema, hint, restore: (data: unknown) => data };
}

const frame = z.object({
	id: z.string().optional(),
	width: z.number().optional(),
	height: z.number().optional(),
	png: z.string().startsWith('iVBOR')
});
export function boardName(i: number) {
	return i ? 'artboard-' + (i + 1) + '.png' : 'artboard.png';
}
export function hydrogenBoard(model: string, step: string, facts: Record<string, unknown>) {
	if (model !== 'gemini-4-hydrogen' || !['select-and-crop', 'review-crops'].includes(step))
		return { facts };
	const key = 'rendered artboard';
	const shots = facts['artboard captures'];
	const multi = Array.isArray(shots) && shots.some((b) => b?.png);
	if (!multi && !frame.safeParse(facts[key]).success) return { facts };
	const parsed = z.array(frame).safeParse(multi ? shots : [facts[key]]);
	if (!parsed.success) throw new ExpectedCliError('Missing viewport PNG.');
	const frames = parsed.data.map((b, i) => ({ ...b, png: boardName(i) }));
	const values: Record<string, unknown> = { ...facts, [key]: multi ? frames : frames[0] };
	if (multi) values['artboard captures'] = frames;
	return { facts: values, artboardPngs: parsed.data.map((b) => b.png) };
}
