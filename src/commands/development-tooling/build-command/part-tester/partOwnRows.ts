// @harness-uid u_kw7hf3onif
import type { BuildRows, ContractRow, PartRows } from '../buildPartRows.types';
import type { PartJudgeInput, PartProps, PartReport } from './partTester.types';

/** How the notes of a reused component start: receipts find what was judged and left by these. */
export const reusedSaid = 'Reused as it is';
export const leftSaid = 'Left to the part that composes it';

const most = 8;
const named = (row: ContractRow) =>
	`${row.id} ${row.kind === 'text' ? 'text' : row.role} "${row.value}"`;
const listed = (rows: ContractRow[]) =>
	rows.slice(0, most).map(named).join(', ') +
	(rows.length > most ? `, and ${rows.length - most} more` : '');

/** A part's fixed rows hold a row: the same design element, kind and value. */
const holds = (part: PartRows, row: ContractRow) =>
	part.rows.some(
		(held) => held.id === row.id && held.kind === row.kind && held.value === row.value
	);

/** The approved page selects its own fixture, with the default serving old plans. */
export function pageExample(
	part: { example?: PartProps; examples?: Record<string, PartProps> },
	pageName?: string
): PartProps | undefined {
	const { example, examples } = part;
	return pageName && examples && Object.hasOwn(examples, pageName)
		? (examples[pageName] ?? example)
		: example;
}

/**
 * Pure: the fixed rows of the parts a check's `--reused` names: the parts that compose a reused
 * component, directly or through other parts, and that the build makes and judges in full,
 * in the order given: nearest first. Undefined without the flag: the part is not one reused as it is.
 */
export function askedReused(names: string | undefined, fixed: BuildRows, own: string) {
	if (names === undefined) return undefined;
	const above = (JSON.parse(names) as string[]).filter((name) => name !== own);
	return above.flatMap((name) => fixed.parts.find((part) => part.part === name) ?? []);
}

const judgedNote = ({ style }: PartRows) =>
	style
		? `${reusedSaid} from the shared component list, so judged on its own rows only: the style of ${style.id} (background, border, corners, padding and text; not its size).`
		: `${reusedSaid} from the shared component list: the plan records no style of this part's own, so nothing of its own was judged here.`;

function leftNote(rows: PartRows, holders: PartRows[]): string {
	const count = rows.rows.length;
	const drawn: { width?: number; height?: number } = rows.style?.width
		? rows.style
		: (rows.box ?? {});
	const { width, height } = drawn;
	const sized = width && height ? ` (${width}x${height} in the design)` : '';
	const content = `${count} content row${count === 1 ? '' : 's'} (${listed(rows.rows)})`;
	const size = `the size that follows from ${count === 1 ? 'it' : 'them'}${sized}`;
	const left = count ? `${content}, ${size}` : `its size${sized}`;
	const by = holders.map((part) => part.part).join(', ');
	return `${leftSaid} and is judged in full with this page's content (${by}): ${left} and the picture against ${rows.picture ?? 'the design crop'}.`;
}

const fullNote = (unheld: ContractRow[]) =>
	unheld.length
		? `${reusedSaid}, but judged in full here: no part that composes it and is judged in full holds ${listed(unheld)}.`
		: `${reusedSaid}, but judged in full here: the build names no part that composes it and is judged in full.`;

/**
 * Pure: what a component the build reuses as it is from the shared list is judged on. It was
 * built for another page, so its example shows that page's content: held to this page's rows it
 * differs on every page. Its own rows are the style of its crop root: background, border,
 * corners, padding and text. The texts and controls inside it, the size that follows from them
 * and the picture are this page's content, and are left to the part that composes it, which is
 * judged in full with that content. A row is left out only when the fixed rows of such a part
 * hold it: one that no part above holds leaves nothing out, and the component is judged in full
 * as any part is. A component that exports an example for this page is judged in full with it.
 */
export function ownRows(
	input: PartJudgeInput,
	examples?: Record<string, PartProps>
): { input: PartJudgeInput; notes: string[] } {
	void examples;
	const { rows, reused } = input;
	const ownOnly = Boolean(input.frameSlot) && !input.layout;
	if (!reused || !ownOnly) return { input, notes: [] };
	const unheld = rows.rows.filter((row) => !reused.some((part) => holds(part, row)));
	if (!reused.length || unheld.length) return { input, notes: [fullNote(unheld)] };
	const holders = reused.filter((part) => rows.rows.some((row) => holds(part, row)));
	const drawn = { struck: undefined, paints: undefined, surfaces: undefined, icons: undefined };
	const content = { ...drawn, bands: undefined, marks: undefined };
	const narrow = { phone: undefined, tablet: undefined };
	const own: PartRows = { ...rows, ...content, ...narrow, rows: [], own: true };
	const notes = [judgedNote(rows), leftNote(rows, holders.length ? holders : reused)];
	return { input: { ...input, rows: own, picture: undefined }, notes };
}

/** Pure: what a reused component was judged on and what was left, as its report's notes say it. */
export const ownRowNotes = (report: Pick<PartReport, 'notes'>) =>
	report.notes.filter((note) => note.startsWith(reusedSaid) || note.startsWith(leftSaid));
