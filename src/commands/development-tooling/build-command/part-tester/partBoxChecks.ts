// @harness-uid u_kw7hf3onif
import type { PartRows, PartSurface } from '../buildPartRows.types';
import { bandMisses } from './partBandChecks';
import { aloneAround, closest, fillMiss, namedRows } from './partBoxFill';
import type { SeenBox } from './partLook.types';
import type { StyleMiss } from './partStyle.types';
import { borderMiss, radiusMiss } from './partStyleChecks';
import type { PlacedRow, RowFailure } from './partTester.types';
import type { PageSight } from './partVisibility.types';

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

type Kind = 'box' | 'band';

/** One design box against the built boxes that hold its rows and no others: the closest one. */
function boxFailure(box: PartSurface, kind: Kind, boxes: SeenBox[], placed: PlacedRow[]) {
	const inside = placed.filter(({ row }) => box.rows.includes(row.id));
	if (!inside.length) return undefined;
	const outside = placed.filter(({ row }) => !box.rows.includes(row.id));
	const best =
		kind === 'band'
			? bandMisses(box, boxes, inside, outside)
			: closest(aloneAround(boxes, inside, outside), (seen) => boxMisses(box, seen));
	if (!best?.length) return undefined;
	const label = `the ${kind} (${box.id}) ${kind === 'band' ? 'behind' : 'around'} ${namedRows(inside)}`;
	const expected = `${best.map(([wanted]) => wanted).join(', ')}, as the design draws ${label}`;
	return { expected, seen: best.map(([, seen]) => seen).join(', ') };
}

/**
 * Pure: each box the design paints around rows, with its style, and each band behind rows,
 * against the built box that holds those rows and no other: its fill (its own or the colour
 * showing through), each side of its border and its corners. Size and padding are told, not
 * failed. A box with no such built box is left to the surface check; a band is judged by
 * `bandMisses`, which finds its top and bottom lines wherever the build draws them.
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
