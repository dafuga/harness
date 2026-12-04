// @harness-uid u_kw7hf3onif
import { gap, lab, rgbGap } from './pictureColour';
import type { CornerShape, PartPicture, Rgb } from './partPicture.types';

/** A corner pixel this close to the part's fill or border is the part's own. */
const cornerGap = 5;

/** The share of a square corner's area a round corner of radius 1 leaves open: 1 - pi/4. */
const openShare = 1 - Math.PI / 4;

/** How many pixels of one row of a corner show the colour around the part before the shape. */
function rowOpen(reach: number, away: (step: number) => number): number | undefined {
	let open = 0;
	for (let step = 0; step < reach; step++) {
		const off = away(step);
		open += Math.max(0, 1 - off);
		if (off > 0.5) return open;
	}
	// A row that never meets the shape lies outside it: the box is a pixel larger there.
	return undefined;
}

/** How far the shape starts from one corner of the box, summed over the rows of the corner. */
function cornerOpen(picture: PartPicture, corner: number, outside: Rgb, edge: Rgb): number {
	const { box, data, width } = picture;
	const size = Math.min(32, Math.floor(box.width / 2), Math.floor(box.height / 2));
	const [back, reach] = [lab(outside), rgbGap(edge, outside)];
	const [dx, dy] = [corner % 2 ? -1 : 1, corner > 1 ? -1 : 1];
	const [x0, y0] = [
		dx > 0 ? box.x : box.x + box.width - 1,
		dy > 0 ? box.y : box.y + box.height - 1
	];
	const rows = Array.from({ length: size }, (_, j) =>
		rowOpen(size, (i) => {
			const at = ((y0 + dy * j) * width + x0 + dx * i) * 4;
			return gap(lab([data[at], data[at + 1], data[at + 2]]), back) / reach;
		})
	).filter((open): open is number => open !== undefined);
	const rest = [...rows.slice(-3)].sort((one, other) => one - other)[1] ?? rows.at(-1) ?? 0;
	return rows.reduce((sum, open) => sum + Math.max(0, open - rest), 0);
}

/** Pure: a radius in a word: square, rounded, or a pill when it is half the shorter side. */
export function cornerShape(radius: number, width: number, height: number): CornerShape {
	if (radius < 1.5) return 'square';
	return radius >= Math.min(width, height) / 2 - 2 ? 'pill' : 'rounded';
}

/**
 * Pure: the radius of a part's corners in pixels, from how much of each corner of its box shows
 * the colour around the part: a round corner of radius r leaves r * r * (1 - pi/4) open. The
 * middle two of the four corners count, so one corner something else covers does not decide.
 */
export function cornerRadius(picture: PartPicture, outside: Rgb, edge: Rgb): number {
	return radiusOf([0, 1, 2, 3].map((corner) => cornerOpen(picture, corner, outside, edge)));
}

/** The radius the middle two of four open corner areas give. */
function radiusOf(open: number[]): number {
	const middle = open.sort((one, other) => one - other).slice(1, 3);
	return Math.round(Math.sqrt((middle[0] + middle[1]) / 2 / openShare) * 10) / 10;
}

/** The colour of one corner pixel of the part's box. */
function cornerPixel({ box, data, width }: PartPicture, corner: number): Rgb {
	const x = corner % 2 ? box.x + box.width - 1 : box.x;
	const y = corner > 1 ? box.y + box.height - 1 : box.y;
	const i = (y * width + x) * 4;
	return [data[i], data[i + 1], data[i + 2]];
}

/**
 * Pure: the radius of a bordered part whose picture shows nothing around its box, as the crop of
 * a centred modal does. A corner pixel that is neither the part's fill nor its border shows what
 * lies behind it, and that corner is measured against its colour; what lies behind may differ
 * from corner to corner. Square corners show only the part.
 */
export function tightRadius(picture: PartPicture, inside: Rgb, edge: Rgb): number {
	const own = (colour: Rgb) => [inside, edge].some((part) => rgbGap(colour, part) <= cornerGap);
	return radiusOf(
		[0, 1, 2, 3].map((corner) => {
			const behind = cornerPixel(picture, corner);
			return own(behind) ? 0 : cornerOpen(picture, corner, behind, edge);
		})
	);
}
