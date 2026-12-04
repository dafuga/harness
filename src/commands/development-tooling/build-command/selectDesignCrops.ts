// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { proposeDesignPlan } from './designPlanProposal';
import { replaceCrop } from './designPlanPictures';
import { elementBoxes, elementText } from './designCropCandidates';
import { selectionFault, selectionPrompt, wrapperFault } from './designCropFacts';
import { oneInstance, sharedPickFault } from './sharedPartCrop';
import { paddedCropBoxes } from './paddedCropBoxes';
import type { Context, Pass, Row } from './reviewDesignCrops.types';
import type { Pick } from './selectDesignCrops.types';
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
/** The boxes of the page's own sections: as picked in this answer, else as kept from an earlier one. */
function sectionBoxes(c: Context, rows: Row[], picks: Pick[]) {
	const sections = (c.parts ?? rows).filter((part) => part.file.startsWith('main-'));
	return sections.flatMap((part) => {
		const pick = picks[rows.indexOf(part)];
		try {
			const kept = part.ids.length ? part.boxes : [];
			const boxes = pick ? elementBoxes(c.elements, pick.ids, pick.separate) : kept;
			return boxes.length ? [{ name: part.name, boxes }] : [];
		} catch {
			return [];
		}
	});
}
const shared = (row: Row) => row.file.startsWith('shared-');
/** Each row's pick as it will be cut: a shared part picked in several places keeps one instance. */
const settled = (c: Context, rows: Row[], items: (Pick & { name: string })[]): Pick[] =>
	named(items, rows).map((item, i) =>
		item && shared(rows[i]) ? { ...item, ids: oneInstance(c.elements, item) } : item
	);
/** Why a shared part's pick would show more than one instance of it, if it would. */
const manyFault = (c: Context, row: Row, item: Pick) =>
	shared(row) && item
		? sharedPickFault(c.elements, { ...item, name: row.name }, c.board)
		: undefined;
/** Why code refuses each row's pick, if it does, and which rows keep their prior crop for it. */
function pickFaults(c: Context, rows: Row[], picks: Pick[], last: boolean) {
	const held = new Set<number>();
	const sections = sectionBoxes(c, rows, picks);
	const faults = picks.map((item, i) => {
		const row = rows[i];
		const fault = selectionFault(c.elements, row, item, last);
		const wrapper = wrapperFault(c.elements, row, item?.ids, sections);
		const many = manyFault(c, row, item);
		if (fault?.hold || wrapper || many) held.add(i);
		return [fault?.text, wrapper, many].filter(Boolean).join(' ') || undefined;
	});
	return { held, text: faults.filter(Boolean).join(' ') };
}
/** Asks a text model which rendered elements make up each part, then cuts exactly those boxes. */
export async function selectElements(c: Context, rows: Row[], pass: Pass) {
	if (!rows.length) return;
	let held = new Set<number>();
	const parts = rows.map((r) => ({
		name: r.name,
		description: r.description,
		// A section of the page is cut whole; only a shared part may be shown by one instance.
		...(r.file.startsWith('main-') ? { section: true } : {}),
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
			const faults = pickFaults(c, rows, settled(c, rows, r.items), last);
			held = faults.held;
			if (faults.text && !last) throw new ExpectedCliError(faults.text);
		}
	);
	for (const [i, item] of settled(c, rows, answer.items).entries()) {
		// A row no model selected acceptably keeps its prior crop, which is judged again.
		if (held.has(i) || !item) continue;
		const row = rows[i];
		row.ids = item.ids;
		row.separate = Boolean(item.separate) && item.ids.length > 1;
		row.boxes = elementBoxes(c.elements, item.ids, row.separate);
		// The picture keeps the free space around each box; what is told of it stays that of its elements.
		const boxes = paddedCropBoxes(c.elements, row.boxes, c.board);
		const part = { name: row.name, file: row.file, boxes };
		row.picture = await replaceCrop(c.page, c.board, part, c.session.run);
	}
}
