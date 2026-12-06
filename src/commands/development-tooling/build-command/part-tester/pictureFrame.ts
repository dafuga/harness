// @harness-uid u_kw7hf3onif
import type { DesignBox } from '../buildPartRows.types';
import { between, dominant, gap, lab, rgbGap, tones } from './pictureColour';
import { cornerRadius, cornerShape } from './pictureCorners';
import type { EdgeMeet, PartPicture, PictureFrame, Rgb, Side } from './partPicture.types';

/** A line along an edge is a border when it differs this much from the colours beside it. */
export const lineGap = 5;
/** A side has a border when this share of its length draws the same line. */
export const lineShare = 0.85;
/** A border line starts within this many pixels of the edge of the part's box. */
const lineDepth = 3;
const sides: Side[] = ['top', 'right', 'bottom', 'left'];

/** The areas of a picture around its part's box, further than `ring` pixels from it. */
function around({ width, height, box }: PartPicture, ring = 0): DesignBox[] {
	const [left, top] = [Math.max(0, box.x - ring), Math.max(0, box.y - ring)];
	const right = Math.min(width, box.x + box.width + ring);
	const bottom = Math.min(height, box.y + box.height + ring);
	return [
		{ x: 0, y: 0, width, height: top },
		{ x: 0, y: bottom, width, height: height - bottom },
		{ x: 0, y: top, width: left, height: bottom - top },
		{ x: right, y: top, width: width - right, height: bottom - top }
	];
}

/**
 * Pure: the colour a picture shows around its part; none when the part fills the picture. A part
 * the design draws a ring around is surrounded by the ring, then by the page: with `ring`, its
 * width, the colour is read beyond it, so the ring is not taken for the page a built part is
 * pictured on. A ring that leaves no room beyond it is read as before.
 */
export function outsideColour(picture: PartPicture, ring = 0) {
	const beyond = around(picture, ring).filter((area) => area.width > 0 && area.height > 0);
	return dominant(tones(picture, ring && beyond.length ? beyond : around(picture)));
}

/** Pure: the colour a built part is pictured on: the one its crop shows beyond its ring, if any. */
export const backdropColour = (picture: PartPicture, style?: { ring?: { width: number } }) =>
	outsideColour(picture, style?.ring?.width);

/** A ring of the box, `deep` pixels inside it and `thick` pixels wide. */
function ring(box: DesignBox, deep: number, thick: number): DesignBox[] {
	const [width, height] = [box.width - 2 * deep, box.height - 2 * deep];
	const inner = { x: box.x + deep, y: box.y + deep, width, height };
	if (width <= 2 * thick || height <= 2 * thick) return [inner];
	const tall = { y: inner.y + thick, width: thick, height: height - 2 * thick };
	return [
		{ ...inner, height: thick },
		{ ...inner, y: inner.y + height - thick, height: thick },
		{ ...tall, x: inner.x },
		{ ...tall, x: inner.x + width - thick }
	];
}

/** Pure: the ring just inside the edges of a part's box, where it shows what it paints itself. */
export function edgeRing(box: DesignBox): DesignBox[] {
	const deep = Math.min(3, Math.floor(Math.min(box.width, box.height) / 4));
	return ring(box, deep, 3);
}

/** Pure: the colour just inside the part's edges: what it paints behind its content. */
export function backgroundColour(picture: PartPicture): Rgb {
	return dominant(tones(picture, edgeRing(picture.box))) ?? [255, 255, 255];
}

/** Where each pixel of one side starts, and the step that leads from it into the box. */
function sideWalks({ x, y, width, height }: DesignBox, side: Side) {
	const flat = side === 'top' || side === 'bottom';
	const step = { top: [0, 1], bottom: [0, -1], left: [1, 0], right: [-1, 0] }[side];
	const far = Math.min(lineDepth, Math.floor((flat ? height : width) / 2));
	const starts = Array.from({ length: flat ? width : height }, (_, t) =>
		flat
			? [x + t, side === 'top' ? y : y + height - 1]
			: [side === 'left' ? x : x + width - 1, y + t]
	);
	return { starts, step, far, deepest: (flat ? height : width) - 1 };
}

/**
 * Walk into the box from one pixel of a side: how deep the part starts, and the line it draws
 * there, if the first pixels differ from what lies four pixels further in. The mixed pixel of
 * an edge that falls between two pixels is no line of its own.
 */
function meet(picture: PartPicture, side: Side, at: number, outside: Rgb): EdgeMeet | undefined {
	const { starts, step, far, deepest } = sideWalks(picture.box, side);
	const pixel = (deep: number): Rgb => {
		const [x, y] = [starts[at][0] + step[0] * deep, starts[at][1] + step[1] * deep];
		const i = (y * picture.width + x) * 4;
		return [picture.data[i], picture.data[i + 1], picture.data[i + 2]];
	};
	const back = lab(outside);
	let deep = 0;
	while (deep < far && gap(lab(pixel(deep)), back) <= lineGap) deep++;
	if (deep >= far) return undefined;
	const inner = pixel(Math.min(deepest, deep + 4));
	let [line, most]: [Rgb | undefined, number] = [undefined, lineGap];
	for (let k = 0; k < 3 && deep + k <= deepest; k++) {
		const colour = pixel(deep + k);
		const off = rgbGap(colour, inner);
		const own = rgbGap(colour, outside) > lineGap && !between(colour, outside, inner);
		if (own && off > most) [line, most] = [colour, off];
	}
	return { deep, ...(line ? { line } : {}) };
}

/** The colour most of the given colours are. */
function common(colours: Rgb[]): Rgb | undefined {
	const data = new Uint8Array(colours.flatMap((colour) => [...colour, 255]));
	const strip = { width: colours.length, height: 1, data };
	return dominant(tones(strip, [{ x: 0, y: 0, width: colours.length, height: 1 }]));
}

/** A line that reaches one end of its side at the very edge of the box turns no round corner. */
function reaches(picture: PartPicture, side: Side, at: number, outside: Rgb): boolean {
	const found = meet(picture, side, at, outside);
	return Boolean(found?.line) && found?.deep === 0;
}

/**
 * The line one side draws where the part starts, and the share of the side that draws it: of
 * its middle third, where even a pill is straight, and of its whole length.
 */
function tracedLine(picture: PartPicture, side: Side, outside: Rgb) {
	const { starts } = sideWalks(picture.box, side);
	const lines = starts.map((_, at) => meet(picture, side, at, outside)?.line);
	const third = Math.floor(starts.length / 3);
	const middle = lines.slice(third, starts.length - third);
	const drawn = (some: (Rgb | undefined)[]) => some.filter(Boolean).length / (some.length || 1);
	const colour = common(middle.flatMap((line) => (line ? [line] : [])));
	const straight = [0, starts.length - 1].every((at) => reaches(picture, side, at, outside));
	return { side, colour, middle: drawn(middle), whole: drawn(lines), straight };
}

/** The corners of the part, measured on the edge it draws: its border line, else its fill. */
function corners(picture: PartPicture, outside: Rgb, edge: Rgb) {
	const { width, height } = picture.box;
	if (rgbGap(edge, outside) <= lineGap) return {};
	const radius = cornerRadius(picture, outside, edge);
	return { radius, corners: cornerShape(radius, width, height) };
}

/**
 * The frame of a part that shows what lies around it. Three sides that draw a line along their
 * middle are a ring, and so are two opposite sides with round corners between them: the line of
 * a pill's round ends is too mixed with its surroundings to read. Any other side must draw its
 * line along its whole length: the stroke of an icon or a letter that touches the edge of a
 * tight box is no border.
 */
function tracedFrame(picture: PartPicture, inside: Rgb, outside: Rgb): PictureFrame {
	const lines = sides.map((side) => tracedLine(picture, side, outside));
	const drawn = lines.filter((line) => line.colour && line.middle >= lineShare);
	const colour = common(drawn.map((line) => line.colour as Rgb));
	const curving = drawn.filter((line) => !line.straight);
	const pair = [0, 1].some((at) => curving.includes(lines[at]) && curving.includes(lines[at + 2]));
	const round = colour && (drawn.length >= 3 || pair) ? corners(picture, outside, colour) : {};
	if (colour && (drawn.length >= 3 || (round.radius ?? 0) >= 1.5))
		return { sides: [...sides], colour, ...round };
	const whole = drawn.filter((line) => line.whole >= lineShare);
	const filled = rgbGap(inside, outside) > lineGap;
	return {
		sides: whole.map((line) => line.side),
		...(whole.length ? { colour: common(whole.map((line) => line.colour as Rgb)) } : {}),
		...(filled ? corners(picture, outside, inside) : {})
	};
}

/** Nothing shows around the part: the line a side draws within 3 pixels of the box edge. */
function edgeBorder({ box, ...picture }: PartPicture, side: Side, inside: Rgb) {
	const flat = side === 'top' || side === 'bottom';
	for (let deep = 0; deep < 3; deep++) {
		const y = side === 'top' ? box.y + deep : box.y + box.height - 1 - deep;
		const x = side === 'left' ? box.x + deep : box.x + box.width - 1 - deep;
		const line = flat ? { ...box, y, height: 1 } : { ...box, x, width: 1 };
		const colour = dominant(tones({ ...picture }, [line]));
		if (colour && rgbGap(colour, inside) > lineGap) return colour;
	}
	return undefined;
}

/**
 * Pure: the frame a part draws: which sides have a border line and its colour, and the radius
 * of its corners, measured from how much of each corner shows the colour around the part.
 * A picture that shows nothing around the part tells the lines at its box edges only.
 */
export function pictureFrame(picture: PartPicture, inside: Rgb, outside?: Rgb): PictureFrame {
	if (outside) return tracedFrame(picture, inside, outside);
	const lines = sides.flatMap((side) => {
		const colour = edgeBorder(picture, side, inside);
		return colour ? [{ side, colour }] : [];
	});
	const colour = common(lines.map((line) => line.colour));
	return { sides: lines.map((line) => line.side), ...(colour ? { colour } : {}) };
}
