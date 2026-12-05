// @harness-uid u_kw7hf3onif
import type { ContractRow, PartMark, PartRows, PartSurface } from './buildPartRows.types';
import { styleWords } from './part-tester/partStyleWords';

const clip = (value: string) => (value.length > 48 ? value.slice(0, 45) + '...' : value);
const label = (row: ContractRow) =>
	`${row.kind === 'text' ? 'text' : row.role} "${clip(row.value)}" (${row.id})`;
const order = (id: string) => Number(id.slice(1));
const byOrder = (one: { id: string }, other: { id: string }) => order(one.id) - order(other.id);

/** What a box paints, in words, with the colour behind it when it paints no background. */
function paintWords({ style, ground }: PartSurface): string {
	if (!style) return '';
	const behind =
		!style.background && ground ? `, no background of its own (${ground} behind it)` : '';
	return `: ${styleWords(style)}${behind}`;
}

/** A design box in words: its rows are one stretch of the design tree, so first and last name it. */
function boxLine(rows: ContractRow[], surface: PartSurface, what: string, where: string) {
	const inside = rows.filter((row) => surface.rows.includes(row.id)).sort(byOrder);
	const stretch = `the ${surface.rows.length} rows from ${label(inside[0])} to ${label(inside.at(-1)!)}`;
	return `- ${what} (${surface.id}) ${where} ${stretch}${paintWords(surface)}`;
}

/** The rows the design draws on either side of a mark, in the order of the design tree. */
function between(rows: ContractRow[], mark: PartMark) {
	const sorted = [...rows].sort(byOrder);
	const before = sorted.filter((row) => order(row.id) < order(mark.id)).at(-1);
	const after = sorted.find((row) => order(row.id) > order(mark.id));
	if (before && after) return `, first between ${label(before)} and ${label(after)}`;
	if (before ?? after) return `, first ${before ? 'after' : 'before'} ${label((before ?? after)!)}`;
	return '';
}

/** Each character the design draws as text, once with every element that draws it. */
function markLines(rows: ContractRow[], marks: PartMark[]): string[] {
	const values = [...new Set(marks.map((mark) => mark.value))];
	return values.map((value) => {
		const drawn = marks.filter((mark) => mark.value === value);
		const [first] = drawn;
		const { colour, fontSize } = first.style;
		const text = ['text', colour, fontSize && `${fontSize}px`].filter(Boolean).join(' ');
		const times = `${drawn.length} time${drawn.length === 1 ? '' : 's'}`;
		const ids = drawn.map((mark) => mark.id).join(', ');
		return `- the character "${value}" drawn as text ${times} (${ids}): ${text}${between(rows, first)}`;
	});
}

/** Pure: the boxes around the part's rows, the bands behind them and the characters it draws, in words. */
export function boxLines(rows: PartRows): string[] {
	return [
		...(rows.surfaces ?? []).map((surface) => boxLine(rows.rows, surface, 'one box', 'around')),
		...(rows.bands ?? []).map((band) => boxLine(rows.rows, band, 'a band', 'behind')),
		...markLines(rows.rows, rows.marks ?? [])
	];
}

/** What the tester judges of a listed box and a listed character; nothing for a contract without them. */
export function boxRule(rows: PartRows): string {
	const styled =
		Boolean(rows.surfaces?.some((surface) => surface.style)) || Boolean(rows.bands?.length);
	const boxes = styled
		? ' A box or band listed with its style is judged on its background, each side of its border and its corners: draw that box around those rows alone.'
		: '';
	const marks = rows.marks?.length
		? ' A character listed is fixed markup of the part, never a prop: write that exact character, in its colour.'
		: '';
	return `${boxes}${marks}`;
}
