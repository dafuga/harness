// @harness-uid u_kw7hf3onif
import { elementBoxes, rectUnion } from './designCropCandidates';
import { cropInside } from './designCropFacts';
import { drawnElements, overlap, paddedCropBoxes, past, sides } from './paddedCropBoxes';
import type { CropRect, Elements } from './designCropCandidates.types';
import type { CropProblem } from './designCropFacts.types';
import type { Crossing, PartPicture, PictureFinding, Side } from './partPictureFault.types';
import type { Size } from './sharedPartCrop.types';
/** Boxes are rounded outward to whole pixels, so two that only touch may overlap by this much. */
export const edgeRounding = 1;
const box = ({ x, y, width, height }: CropRect): CropRect => ({ x, y, width, height });
/** Whether a box lies in one of a picture's areas, give or take the rounding of its edges. */
const within = (e: CropRect, areas: CropRect[]) =>
	areas.some((a) => sides.every((side) => past(e, a)[side] <= edgeRounding));
const named = (e: Elements[number]) => {
	const what = (e.text || e.label).slice(0, 32);
	return what ? e.tag + ': ' + what : e.tag;
};
/** The sides of a box that another one crosses: it lies partly inside and partly outside, beyond rounding. */
export function crossedSides(e: CropRect, b: CropRect): Side[] {
	const out = past(e, b);
	return overlap(e, b, edgeRounding) ? sides.filter((side) => out[side] > edgeRounding) : [];
}
/** The picked elements with everything inside them, and the elements they lie inside. */
function family(elements: Elements, ids: string[]) {
	const parent = new Map(elements.map((e) => [e.id, e.parent]));
	const [own, above] = [new Set(ids), new Set<string>()];
	for (const id of ids)
		for (let up = parent.get(id); up && up !== '-'; up = parent.get(up)) above.add(up);
	// Rows are listed parents first, so one pass reaches every descendant.
	for (const e of elements) if (own.has(e.parent)) own.add(e.id);
	return { own, above };
}
/**
 * Everything drawn that the edge of a picture cuts through: content of the part itself, or a
 * neighbour. A box holding the whole area, or one the part lies inside, is its surroundings.
 */
export function edgeCrossings(elements: Elements, areas: CropRect[], ids: string[]): Crossing[] {
	const { own, above } = family(elements, ids);
	const judged = new Set([...ids, ...drawnElements(elements).map((e) => e.id)]);
	return elements
		.filter((e) => judged.has(e.id) && !above.has(e.id) && !within(e.rect, areas))
		.flatMap((e) => {
			const cut = areas.filter((a) => !cropInside(a, e.rect));
			const crossed = sides.filter((s) => cut.some((a) => crossedSides(e.rect, a).includes(s)));
			return crossed.length ? [{ name: named(e), own: own.has(e.id), sides: crossed }] : [];
		});
}
/** What a picture that holds nothing drawn whole is: blank, or only a piece of what lies across it. */
function nothingWhole(elements: Elements, areas: CropRect[]) {
	const shown = drawnElements(elements);
	if (shown.some((e) => within(e.rect, areas))) return undefined;
	// A line of text or a drawing around the whole picture is cut by it; a filled box around it is its background.
	const across = shown.filter(
		(e) => (e.text || !e.painted) && areas.some((a) => overlap(e.rect, a, edgeRounding))
	);
	return across.length ? 'only a piece of ' + across.map(named).join('; ') : 'blank';
}
/** Why a part named exactly as text the design shows is refused: nothing reading that name lies whole in its picture. */
function otherContent(elements: Elements, areas: CropRect[], name: string) {
	const same = (text: string) => text.trim().toLowerCase() === name.trim().toLowerCase();
	const reading = elements.filter((e) => same(e.text) || same(e.label));
	if (!reading.length || reading.some((e) => within(e.rect, areas))) return undefined;
	return 'shows other content: nothing reading "' + name + '" lies whole in its picture';
}
const listed = (crossings: Crossing[], own: boolean) =>
	crossings
		.filter((c) => c.own === own)
		.map((c) => c.name + ' at its ' + c.sides.join(' and ') + ' edge')
		.join('; ');
/** What the edge of a picture cuts through, as the faults it makes: a clipped part, a piece of a neighbour, or both. */
function edgeFaults(elements: Elements, areas: CropRect[], ids: string[]) {
	const crossings = edgeCrossings(elements, areas, ids);
	const [own, beside] = [listed(crossings, true), listed(crossings, false)];
	// With no pick to tell them apart, whatever is cut is named as cut.
	const cut = ids.length ? own : [own, beside].filter(Boolean).join('; ');
	return {
		cut: cut && 'is clipped: its picture cuts through ' + cut,
		beside: ids.length && beside && 'shows part of a neighbour: its picture cuts through ' + beside
	};
}
/** What is wrong with what a picture holds, whatever it was cut from, in a reviewer's word and in full. */
function contentFault(elements: Elements, areas: CropRect[], part: PartPicture) {
	const { cut, beside } = edgeFaults(elements, areas, part.ids);
	const bare = nothingWhole(elements, areas);
	const empty = bare && 'holds nothing of the design whole';
	const problem: CropProblem = cut ? 'clipped' : 'extra';
	// A picture that cuts through all it shows is named by its cuts; with none it is blank or lies inside one line.
	if (cut || beside) return { problem, text: [empty, cut, beside].filter(Boolean).join(', and ') };
	if (empty) return { problem: 'empty' as const, text: empty + ': its picture is ' + bare };
	const other = otherContent(elements, areas, part.name);
	return other ? { problem: 'unrelated' as const, text: other } : undefined;
}
/**
 * What is wrong with the picture of a part: it holds nothing drawn whole, its edge cuts through the
 * part or a neighbour, it lacks the text the part is named after, or it is not the box of the elements
 * it was cut from with their free space. A picture with no pick is judged on what it holds alone.
 */
export function partPictureFinding(
	elements: Elements,
	part: PartPicture,
	board: Size
): PictureFinding | undefined {
	const cut = part.ids.length ? elementBoxes(elements, part.ids, part.separate) : [box(part)];
	const pieces = part.ids.length ? paddedCropBoxes(elements, cut, board) : cut;
	const fault = contentFault(elements, part.separate ? pieces : [box(part)], part);
	if (fault) return { problem: fault.problem, reason: part.name + ' ' + fault.text + '.' };
	const whole = rectUnion(pieces);
	if (sides.every((side) => past(box(part), whole)[side] === 0)) return undefined;
	const size = (r: CropRect) => r.width + ' by ' + r.height + ' at ' + r.x + ',' + r.y;
	const own = 'its elements with their free space are ' + size(whole);
	const reason = ' is not cut at its own box: its picture is ' + size(part) + ', ' + own + '.';
	return { problem: 'clipped', reason: part.name + reason };
}
/** Why the scripted plan check refuses the picture of a part, if it does. */
export const partPictureFault = (elements: Elements, part: PartPicture, board: Size) =>
	partPictureFinding(elements, part, board)?.reason;
