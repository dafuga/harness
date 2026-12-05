// @harness-uid u_kw7hf3onif
import type { DesignBox } from '../buildPartRows.types';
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

/**
 * How far the shape starts from one corner of the box in each row of the corner, or in each
 * column when `upright`, against the colour that shows around the shape there.
 */
function cornerRows(
	picture: PartPicture,
	corner: number,
	[outside, edge]: Rgb[],
	upright = false
): number[] {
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
			const [across, down] = upright ? [j, i] : [i, j];
			const at = ((y0 + dy * down) * width + x0 + dx * across) * 4;
			return gap(lab([data[at], data[at + 1], data[at + 2]]), back) / reach;
		})
	).filter((open): open is number => open !== undefined);
	const rest = [...rows.slice(-3)].sort((one, other) => one - other)[1] ?? rows.at(-1) ?? 0;
	return rows.map((open) => Math.max(0, open - rest));
}

const total = (rows: number[]) => rows.reduce((sum, open) => sum + open, 0);

/** How far the shape starts from one corner of the box, summed over the rows of the corner. */
const cornerOpen = (picture: PartPicture, corner: number, outside: Rgb, edge: Rgb) =>
	total(cornerRows(picture, corner, [outside, edge]));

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
 * The rows of a corner follow the arc of a round corner when they miss it by at most this share
 * of the open area. Measured on drawn corners: a round corner of 3 to 24px misses its own arc by
 * at most 0.08 and the takeover dialog's by 0.04; a dark triangle in the corner misses it by
 * 0.19, a quarter disc by 0.35 or more, a square badge by 0.49 and a bar by 0.6.
 */
const arcMiss = 0.12;
/** A corner another corner's wedge explains is cut when this share of it shows that colour. */
const coveredShare = 0.5;

/** The radius the open rows of a corner give, and how far they lie from that radius's arc. */
function arcOf(rows: number[]) {
	const radius = Math.sqrt(total(rows) / openShare);
	const arc = (row: number) => {
		const down = radius - row - 0.5;
		return down <= 0 ? 0 : radius - Math.sqrt(radius * radius - down * down);
	};
	const off = rows.reduce((sum, open, row) => sum + Math.abs(open - arc(row)), 0);
	return { radius, miss: off / (total(rows) || 1) };
}

/**
 * One corner of a part's box that shows what lies behind the part: its radius and that colour.
 * Three things tell such a wedge from something the part draws there. It touches the very
 * corner of the box. Its colour is neither the part's fill nor its border line. And its shape
 * is what a round corner leaves open, read along the rows and along the columns: widest at the
 * box edge and closed by the arc, where an icon, a badge or a close button is not.
 */
function wedge(picture: PartPicture, corner: number, inside: Rgb, edge: Rgb) {
	const behind = cornerPixel(picture, corner);
	if ([inside, edge].some((own) => rgbGap(behind, own) <= cornerGap)) return undefined;
	const [flat, upright] = [false, true].map((turned) =>
		arcOf(cornerRows(picture, corner, [behind, edge], turned))
	);
	if (Math.max(flat.miss, upright.miss) > arcMiss) return undefined;
	const radius = Math.round(((flat.radius + upright.radius) / 2) * 10) / 10;
	return radius >= 1.5 ? { radius, behind } : undefined;
}

/**
 * Pure: whether a pixel lies outside the arc of the corner of the box nearest to it, each corner
 * with its own radius (top left, top right, bottom left, bottom right), `inset` pixels in.
 */
export const outsideCorners =
	(box: DesignBox, radii: number[], inset: number) => (x: number, y: number) => {
		const [right, bottom] = [x - box.x >= box.width / 2, y - box.y >= box.height / 2];
		const round = radii[(right ? 1 : 0) + (bottom ? 2 : 0)];
		const across = right ? x - (box.x + box.width - 1 - round) : box.x + round - x;
		const down = bottom ? y - (box.y + box.height - 1 - round) : box.y + round - y;
		return across > 0 && down > 0 && Math.hypot(across, down) > round - inset;
	};

/** The share of one corner outside an arc of that radius that shows a colour `behind` accepts. */
function shownBehind(
	picture: PartPicture,
	corner: number,
	radius: number,
	behind: (colour: Rgb) => boolean
) {
	const { box, data, width } = picture;
	const radii = [0, 1, 2, 3].map((at) => (at === corner ? radius : 0));
	const cut = outsideCorners(box, radii, 0);
	let [outside, shown] = [0, 0];
	for (let y = box.y; y < box.y + box.height; y++)
		for (let x = box.x; x < box.x + box.width; x++) {
			if (!cut(x, y)) continue;
			const at = (y * width + x) * 4;
			outside++;
			if (behind([data[at], data[at + 1], data[at + 2]])) shown++;
		}
	return outside ? shown / outside : 0;
}

/**
 * Pure: the radius of each corner of a part whose picture shows nothing around its box, as the
 * crop of a centred dialog does: top left, top right, bottom left, bottom right, 0 for a corner
 * that shows only the part. Any of the four may show what lies behind the part, and that may
 * differ from corner to corner. A corner something else reaches into, words of the page behind,
 * is cut like the widest of the others when its very corner or most of it shows what one of
 * them shows.
 */
export function cornerWedges(picture: PartPicture, inside: Rgb, edge: Rgb): number[] {
	const found = [0, 1, 2, 3].map((corner) => wedge(picture, corner, inside, edge));
	const open = found.flatMap((corner) => (corner ? [corner] : []));
	if (!open.length) return [0, 0, 0, 0];
	const widest = Math.max(...open.map((corner) => corner.radius));
	const behind = (colour: Rgb) => open.some((corner) => rgbGap(colour, corner.behind) <= cornerGap);
	return found.map((corner, at) => {
		if (corner) return corner.radius;
		const reached =
			behind(cornerPixel(picture, at)) || shownBehind(picture, at, widest, behind) >= coveredShare;
		return reached ? widest : 0;
	});
}
