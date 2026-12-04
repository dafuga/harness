// @harness-uid u_kw7hf3onif
import { rectUnion } from './designCropCandidates';
import { cropInside, drawn } from './designCropFacts';
import { likeSiblings } from './repeatedInstance';
import type { CropRect, Elements } from './designCropCandidates.types';
import type { Side } from './partPictureFault.types';
import type { Size } from './sharedPartCrop.types';
/**
 * Free space kept around a part in its picture, in design pixels: more than rounding and the pixel
 * or two an outline or soft edge takes, and no more than the smallest step of a 4 px spacing scale.
 */
export const cropPadding = 4;
/** The most of a box's edge that its border takes: the padding of a part inside it stops this short. */
const borderWidth = 2;
export const sides: Side[] = ['left', 'top', 'right', 'bottom'];
/** How far one box reaches past each side of another. */
export const past = (e: CropRect, b: CropRect): Record<Side, number> => ({
	left: b.x - e.x,
	top: b.y - e.y,
	right: e.x + e.width - b.x - b.width,
	bottom: e.y + e.height - b.y - b.height
});
/** Whether two boxes share more than a strip of the given thickness. */
export function overlap(e: CropRect, b: CropRect, beyond: number) {
	const wide = Math.min(e.x + e.width, b.x + b.width) - Math.max(e.x, b.x);
	const high = Math.min(e.y + e.height, b.y + b.height) - Math.max(e.y, b.y);
	return wide > beyond && high > beyond;
}
/** The elements that draw something at their own box: a fill or border, a drawing or field, or text not listed as runs of its own. */
export function drawnElements(elements: Elements) {
	const runs = new Set(elements.filter((e) => e.tag === 'text').map((e) => e.parent));
	return elements.filter(
		(e) => e.painted || drawn.has(e.tag) || (Boolean(e.text) && !runs.has(e.id))
	);
}
/** One side of a box grown by a number of pixels: the strip added, and the box with it. */
function grow(at: CropRect, side: Side, by: number) {
	const across = side === 'left' || side === 'right';
	const strip = {
		x: at.x + (side === 'left' ? -by : 0) + (side === 'right' ? at.width : 0),
		y: at.y + (side === 'top' ? -by : 0) + (side === 'bottom' ? at.height : 0),
		width: across ? by : at.width,
		height: across ? at.height : by
	};
	return { strip, grown: rectUnion([at, strip]) };
}
/**
 * The other instances of a part cut from one element the design repeats. Whatever each draws, a
 * line below a row for one, its box is no free space: a strip of it would show as a frame.
 */
function otherInstances(elements: Elements, start: CropRect) {
	const cut = elements.filter((e) => sides.every((side) => past(e.rect, start)[side] === 0));
	return cut.flatMap((e) => likeSiblings(elements, e.id));
}
/**
 * Grows a box by up to the padding on each side in turn, while the strip added is free: inside the
 * artboard and a listed box, since nothing is known of what lies beyond them, touching nothing drawn
 * beside the part and no other instance of it, and a border's width clear of the edge of every drawn
 * box around it.
 */
function padded(elements: Elements, start: CropRect, board: Size): CropRect {
	const known = [...drawnElements(elements), ...otherInstances(elements, start)];
	const beside = known.filter((e) => !cropInside(e.rect, start));
	const around = (e: CropRect, grown: CropRect, side: Side) =>
		cropInside(grown, e) && past(e, grown)[side] >= borderWidth;
	const free = (side: Side, { strip, grown }: ReturnType<typeof grow>) =>
		cropInside(grown, { x: 0, y: 0, ...board }) &&
		elements.some((e) => cropInside(grown, e.rect)) &&
		beside.every((e) => around(e.rect, grown, side) || !overlap(e.rect, strip, 0));
	let at: CropRect = { x: start.x, y: start.y, width: start.width, height: start.height };
	for (const side of sides) {
		const steps = Array.from({ length: cropPadding }, (_, i) => grow(at, side, cropPadding - i));
		at = steps.find((step) => free(side, step))?.grown ?? at;
	}
	return at;
}
/** The boxes a part's picture is cut from: each picked box with the free space around it. */
export function paddedCropBoxes(elements: Elements, boxes: CropRect[], board: Size): CropRect[] {
	return boxes.map((b) => padded(elements, b, board));
}
