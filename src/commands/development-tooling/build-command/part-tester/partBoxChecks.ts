// @harness-uid u_kw7hf3onif
import type { PartRows, PartSurface } from '../buildPartRows.types';
import type { SeenBox } from './partLook.types';
import { rowLabel } from './partOrder';
import type { StyleFacts, StyleMiss } from './partStyle.types';
import { borderMiss, radiusMiss, sameColour } from './partStyleChecks';
import { borderWords, radiusWords } from './partStyleWords';
import type { PlacedRow, RowFailure } from './partTester.types';
import type { Edges, PageSight } from './partVisibility.types';

/** A built box holds a row when the row lies inside it, give or take a pixel. */
export const holds = (box: Edges, row: Edges) =>
	box[0] <= row[0] + 1 && box[1] <= row[1] + 1 && box[2] >= row[2] - 1 && box[3] >= row[3] - 1;

/** The background a person sees in a box: its own, else the colour that shows through it. */
const backgroundWords = (style: StyleFacts, ground?: string) => {
	if (style.background) return `background ${style.background}`;
	return ground ? `no background of its own (${ground} shows through)` : 'no background';
};

/** The fill of a design box against a built one: each its own, or the colour behind it. */
function fillMiss(design: PartSurface, seen: SeenBox): StyleMiss | undefined {
	const wanted = design.style?.background ?? design.ground;
	if (!wanted) return undefined;
	const drawn = seen.style.background ?? seen.ground;
	if (drawn && sameColour(wanted, drawn)) return undefined;
	return [
		backgroundWords(design.style ?? {}, design.ground),
		backgroundWords(seen.style, seen.ground)
	];
}

/** What a built box paints differently from the design's: its fill, each side of its border, its corners. */
function boxMisses(design: PartSurface, seen: SeenBox): StyleMiss[] {
	const style = design.style ?? {};
	const misses = [
		fillMiss(design, seen),
		borderMiss(style, seen.style),
		radiusMiss(style, seen.style)
	];
	return misses.filter((miss): miss is StyleMiss => Boolean(miss));
}

/** What the design paints of a box, in words, for a band nothing is painted behind. */
function paintedWords({ style = {}, ground }: PartSurface): string {
	const fill = style.background || ground ? backgroundWords(style, ground) : '';
	const said = [
		fill,
		style.border && borderWords(style.border),
		style.radius && radiusWords(style.radius)
	];
	return said.filter(Boolean).join(', ');
}

const named = (inside: PlacedRow[]) => {
	const [first, ...rest] = inside.map(({ row }) => rowLabel(row));
	return rest.length ? `${first} ${rest.length > 1 ? 'to' : 'and'} ${rest.at(-1)}` : first;
};

type Kind = 'box' | 'band';

/** One design box against the built boxes that hold its rows and no others: the closest one. */
function boxFailure(box: PartSurface, kind: Kind, boxes: SeenBox[], placed: PlacedRow[]) {
	const inside = placed.filter(({ row }) => box.rows.includes(row.id));
	if (!inside.length) return undefined;
	const outside = placed.filter(({ row }) => !box.rows.includes(row.id));
	const candidates = boxes.filter(
		({ edges }) =>
			inside.every((row) => holds(edges, row.edges)) &&
			!outside.some((row) => holds(edges, row.edges))
	);
	const label = `the ${kind} (${box.id}) ${kind === 'band' ? 'behind' : 'around'} ${named(inside)}`;
	if (!candidates.length)
		return kind === 'band'
			? {
					expected: `${paintedWords(box)}, as the design draws ${label}`,
					seen: 'nothing painted behind these rows alone'
				}
			: undefined;
	const [best] = candidates
		.map((seen) => boxMisses(box, seen))
		.sort((one, other) => one.length - other.length);
	if (!best.length) return undefined;
	const expected = `${best.map(([wanted]) => wanted).join(', ')}, as the design draws ${label}`;
	return { expected, seen: best.map(([, seen]) => seen).join(', ') };
}

/**
 * Pure: each box the design paints around rows, with its style, and each band behind rows,
 * against the built box that holds those rows and no other: its fill (its own or the colour
 * showing through), each side of its border and its corners. Size and padding are told, not
 * failed. A band nothing is painted behind fails; a box with none is left to the surface check.
 * A contract without box styles or bands, or a sight that read no boxes, judges nothing here.
 */
export function boxFailures(
	wanted: PartRows,
	sight: PageSight,
	placed: PlacedRow[],
	viewport: string
): RowFailure[] {
	if (!sight.boxes) return [];
	const judged: [PartSurface, Kind][] = [
		...(wanted.surfaces ?? [])
			.filter((box) => box.style)
			.map((box): [PartSurface, Kind] => [box, 'box']),
		...(wanted.bands ?? []).map((band): [PartSurface, Kind] => [band, 'band'])
	];
	return judged.flatMap(([box, kind]) => {
		const said = boxFailure(box, kind, sight.boxes!, placed);
		return said ? [{ row: box.id, check: 'style' as const, viewport, ...said }] : [];
	});
}
