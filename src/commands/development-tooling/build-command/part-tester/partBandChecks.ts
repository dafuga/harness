// @harness-uid u_kw7hf3onif
import type { PartSurface } from '../buildPartRows.types';
import { aloneAround, backgroundWords, closest, fillMiss, holds } from './partBoxFill';
import type { SeenBox } from './partLook.types';
import type { StyleEdge, StyleMiss } from './partStyle.types';
import { radiusMiss, sameColour } from './partStyleChecks';
import { borderSides, borderWords } from './partStyleWords';
import type { PlacedRow } from './partTester.types';

const nothing = 'nothing painted behind these rows alone';
interface Span {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

const spanOf = (rows: PlacedRow[]): Span => ({
	left: Math.min(...rows.map(({ edges }) => edges[0])),
	top: Math.min(...rows.map(({ edges }) => edges[1])),
	right: Math.max(...rows.map(({ edges }) => edges[2])),
	bottom: Math.max(...rows.map(({ edges }) => edges[3]))
});
const sameLine = (one: StyleEdge, other: StyleEdge) =>
	Math.abs(one.width - other.width) <= 1 &&
	one.line === other.line &&
	sameColour(one.colour, other.colour);
const lineWords = (edge: StyleEdge) => `a line ${edge.width}px ${edge.line} ${edge.colour} there`;

/**
 * Where a line on the top or bottom of a band may lie: between its rows and the nearest row
 * beyond them in the same column, or within the band's height when there is none.
 */
function gap(side: 'top' | 'bottom', span: Span, outside: PlacedRow[], reach: number) {
	const column = outside.filter(({ edges }) => edges[0] < span.right && edges[2] > span.left);
	if (side === 'top') {
		const above = column.map(({ edges }) => edges[3]).filter((y) => y <= span.top + 1);
		return [above.length ? Math.max(...above) : span.top - reach, span.top];
	}
	const below = column.map(({ edges }) => edges[1]).filter((y) => y >= span.bottom - 1);
	return [span.bottom, below.length ? Math.min(...below) : span.bottom + reach];
}

/** Every horizontal line a person sees across the rows: the top or bottom border of any box. */
function linesAcross(boxes: SeenBox[], span: Span) {
	return boxes.flatMap(({ edges, style }) => {
		if (edges[0] > span.left + 1 || edges[2] < span.right - 1) return [];
		const { top, bottom } = borderSides(style.border);
		const lines = [top && { y: edges[1], edge: top }, bottom && { y: edges[3], edge: bottom }];
		return lines.filter((line): line is { y: number; edge: StyleEdge } => Boolean(line));
	});
}

/**
 * The line a band draws above or below its rows, wherever the build draws it: on the band's own
 * box, or on the next row's box at the same place. A person sees one line between two rows.
 */
function lineMisses(band: PartSurface, rows: PlacedRow[][], boxes: SeenBox[], alone: boolean) {
	const [inside, outside] = rows;
	const wanted = borderSides(band.style?.border);
	const span = spanOf(inside);
	const lines = linesAcross(boxes, span);
	return (['top', 'bottom'] as const).flatMap((side): StyleMiss[] => {
		const edge = wanted[side];
		if (!edge) return [];
		const [low, high] = gap(side, span, outside, band.style?.height ?? 0);
		const near = lines.filter(({ y }) => y >= low - 1 && y <= high + 1);
		if (near.some((line) => sameLine(line.edge, edge))) return [];
		const seen = near.length ? near.map((line) => lineWords(line.edge)).join(', ') : nothing;
		return [[borderWords({ [side]: edge }), alone && !near.length ? `no border-${side}` : seen]];
	});
}

/** The left and right sides of a band against its own built box, strictly. */
function sideMisses(band: PartSurface, seen?: SeenBox): StyleMiss[] {
	const [wanted, drawn] = [borderSides(band.style?.border), borderSides(seen?.style.border)];
	return (['left', 'right'] as const).flatMap((side): StyleMiss[] => {
		const [one, other] = [wanted[side], drawn[side]];
		if ((!one && !other) || (one && other && sameLine(one, other))) return [];
		const said = (edge?: StyleEdge) => (edge ? borderWords({ [side]: edge }) : `no border-${side}`);
		return [[said(one), seen ? said(other) : nothing]];
	});
}

/** A band's fill, sides and corners against its own built box, or the box behind its rows. */
function ownMisses(band: PartSurface, seen?: SeenBox, holder?: SeenBox): StyleMiss[] {
	const style = band.style ?? {};
	// An own fill needs a box around the rows alone; a see-through band shows what lies behind.
	const behind = style.background ? seen : (seen ?? holder);
	const unpainted: StyleMiss | undefined = style.background
		? [backgroundWords(style), nothing]
		: undefined;
	const fill = behind ? fillMiss(band, behind) : unpainted;
	const corners = seen && radiusMiss(style, seen.style);
	const misses = [fill, ...sideMisses(band, seen), corners];
	return misses.filter((miss): miss is StyleMiss => Boolean(miss));
}

/**
 * Pure: what the build paints differently from a band behind rows. Its own fill needs a box
 * around those rows alone; a band that only lets the colour behind it show is compared with the
 * innermost box behind its rows. Its top and bottom lines are found wherever a box draws them
 * between its rows and the next ones; its left and right sides and corners on its own box.
 */
export function bandMisses(
	band: PartSurface,
	boxes: SeenBox[],
	inside: PlacedRow[],
	outside: PlacedRow[]
): StyleMiss[] {
	const alone = aloneAround(boxes, inside, outside);
	const area = ({ edges }: SeenBox) => (edges[2] - edges[0]) * (edges[3] - edges[1]);
	const holder = boxes
		.filter(({ edges }) => inside.every((row) => holds(edges, row.edges)))
		.sort((one, other) => area(one) - area(other))[0];
	const own = alone.length
		? (closest(alone, (seen) => ownMisses(band, seen, holder)) ?? [])
		: ownMisses(band, undefined, holder);
	return [...own, ...lineMisses(band, [inside, outside], boxes, alone.length > 0)];
}
