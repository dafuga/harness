// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { proposeDesignPlan } from './designPlanProposal';
import { replaceCrop } from './designPlanPictures';
import { elementBoxes, elementText } from './designCropCandidates';
import { selectionFault, selectionPrompt } from './designCropFacts';
import type { Context, Pass, Row } from './reviewDesignCrops.types';
const selection = z.strictObject({
	items: z.array(
		z.strictObject({
			name: z.string(),
			ids: z.array(z.string()).min(1),
			separate: z.boolean().optional()
		})
	)
});
export function allNames(items: { name: string }[], rows: Row[]) {
	if (items.length !== rows.length || items.some((x, i) => x.name !== rows[i].name))
		throw new ExpectedCliError('Return each exact part name once and in the supplied order.');
}
/** Pairs each row with the answer given under its name, if any. */
export const named = <T extends { name: string }>(items: T[], rows: Row[]) =>
	rows.map((row) => items.find((x) => x.name === row.name));
/** Asks a text model which rendered elements make up each part, then cuts exactly those boxes. */
export async function selectElements(c: Context, rows: Row[], pass: Pass) {
	if (!rows.length) return;
	const held = new Set<number>();
	const parts = rows.map((r) => ({
		name: r.name,
		description: r.description,
		priorIds: r.ids,
		failed: r.priorFailures
	}));
	const prompt = [selectionPrompt, 'Parts: ' + JSON.stringify(parts), elementText(c.elements)];
	const answer = await proposeDesignPlan(
		c.session,
		{
			stage: 'elements-' + pass.index,
			rung: pass.rung,
			schema: selection,
			images: [],
			prompt: prompt.join('\n')
		},
		(r, last) => {
			// The last model's answer is used row by row: an incomplete one must not discard the review.
			if (!last) allNames(r.items, rows);
			held.clear();
			const faults = named(r.items, rows).map((item, i) => {
				const fault = selectionFault(c.elements, rows[i], item, last);
				if (fault?.hold) held.add(i);
				return fault?.text;
			});
			if (faults.some(Boolean) && !last)
				throw new ExpectedCliError(faults.filter(Boolean).join(' '));
		}
	);
	for (const [i, item] of named(answer.items, rows).entries()) {
		// A row no model selected acceptably keeps its prior crop, which is judged again.
		if (held.has(i) || !item) continue;
		const row = rows[i];
		row.ids = item.ids;
		row.separate = Boolean(item.separate) && item.ids.length > 1;
		row.boxes = elementBoxes(c.elements, item.ids, row.separate);
		const part = { name: row.name, file: row.file, boxes: row.boxes };
		row.picture = await replaceCrop(c.page, c.board, part, c.session.run);
	}
}
