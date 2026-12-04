// @harness-uid u_kw7hf3onif
import type { PartSurface } from '../buildPartRows.types';
import type { SeenBox } from './partLook.types';
import { rowLabel } from './partOrder';
import type { StyleFacts, StyleMiss } from './partStyle.types';
import { sameColour } from './partStyleChecks';
import type { PlacedRow } from './partTester.types';
import type { Edges } from './partVisibility.types';

/** A built box holds a row when the row lies inside it, give or take a pixel. */
export const holds = (box: Edges, row: Edges) =>
	box[0] <= row[0] + 1 && box[1] <= row[1] + 1 && box[2] >= row[2] - 1 && box[3] >= row[3] - 1;

/** The background a person sees in a box: its own, else the colour that shows through it. */
export const backgroundWords = (style: StyleFacts, ground?: string) => {
	if (style.background) return `background ${style.background}`;
	return ground ? `no background of its own (${ground} shows through)` : 'no background';
};

/** The fill of a design box against a built one: each its own, or the colour behind it. */
export function fillMiss(design: PartSurface, seen: SeenBox): StyleMiss | undefined {
	const wanted = design.style?.background ?? design.ground;
	if (!wanted) return undefined;
	const drawn = seen.style.background ?? seen.ground;
	if (drawn && sameColour(wanted, drawn)) return undefined;
	return [
		backgroundWords(design.style ?? {}, design.ground),
		backgroundWords(seen.style, seen.ground)
	];
}

/** The built boxes that hold every given row and none of the others. */
export const aloneAround = (boxes: SeenBox[], inside: PlacedRow[], outside: PlacedRow[]) =>
	boxes.filter(
		({ edges }) =>
			inside.every((row) => holds(edges, row.edges)) &&
			!outside.some((row) => holds(edges, row.edges))
	);

/** The rows of a design box in words: one, two, or the first to the last. */
export const namedRows = (inside: PlacedRow[]) => {
	const [first, ...rest] = inside.map(({ row }) => rowLabel(row));
	return rest.length ? `${first} ${rest.length > 1 ? 'to' : 'and'} ${rest.at(-1)}` : first;
};

/** The fewest misses among candidates, by a judge of one candidate; undefined for none. */
export function closest<Seen>(candidates: Seen[], misses: (seen: Seen) => StyleMiss[]) {
	return candidates.map(misses).sort((one, other) => one.length - other.length)[0];
}
