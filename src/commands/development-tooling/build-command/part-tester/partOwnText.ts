// @harness-uid u_kw7hf3onif
import type { PartRows } from '../buildPartRows.types';
import type { RowFailure } from './partTester.types';
import type { PageSight } from './partVisibility.types';

/** The texts a person reads in a render (a glyph alone is an icon), less the ones passed in. */
export const ownTexts = (sight: PageSight, passed: Set<string> = new Set()) =>
	sight.texts.filter((text) => /[\p{L}\p{N}]/u.test(text) && !passed.has(text));

/** How a failure names the texts a part shows by itself. */
export const ownTextSeen = (texts: string[]) =>
	`its own text ${texts.map((text) => `"${text}"`).join(', ')}`;

/** Controls that show a text inside themselves: a placeholder, or the value they hold. */
const fieldRoles = new Set(['textbox', 'searchbox', 'combobox', 'spinbutton']);
const folded = (text: string) => text.replace(/\s+/g, '').toLowerCase();

/**
 * The field rows of a part. The design tree gives what a field shows (its placeholder) as the
 * field's name, so it is a control row and never a text row. A button's label is a text row too.
 */
export const fieldRows = (wanted: PartRows) =>
	wanted.rows.filter((row) => row.kind === 'control' && fieldRoles.has(row.role ?? ''));

/** What the worker of a part with a field and no text row is told, in place of "draw none". */
export const fieldTextRule =
	"The crop shows no text outside its field: draw none. Where the crop shows the name of the control row inside the field, that is the field's placeholder or value: take it as a prop; it is not text of the part's own. A label, count or caption near the field belongs to the part that composes this one; an accessible name (aria-label) is not visible text. The shared tester fails this part if it shows any other text.";

/**
 * A part cropped at an element whose crop shows no text; a frame is judged on its slot render,
 * and a reused component judged on its own rows shows its own example's text.
 */
export const showsNoText = (wanted: PartRows) =>
	Boolean(wanted.box) &&
	!wanted.own &&
	!wanted.rows.some((row) => row.kind === 'text') &&
	!wanted.slots?.some((slot) => slot.frame);

/**
 * Pure: a part whose crop shows no text draws none. With no text row nothing else judges what it
 * shows, and a caption it draws is one the part that composes it can neither change nor remove.
 * What a field the render reaches shows of its own row, as placeholder or value, is the row's.
 */
export function noTextFailures(wanted: PartRows, sight: PageSight, viewport: string): RowFailure[] {
	if (!showsNoText(wanted)) return [];
	const fields = new Set(fieldRows(wanted));
	const held = wanted.rows.filter((row, at) => fields.has(row) && sight.rows[at]?.ok);
	const shown = held.flatMap((row) => [row.value, ...(row.placeholder ? [row.placeholder] : [])]);
	const names = new Set(shown.map(folded));
	const own = ownTexts(sight).filter((text) => !names.has(folded(text)));
	if (!own.length) return [];
	const shows = fields.size
		? 'no text but what its field holds: the crop shows no other'
		: 'no text: the crop shows none';
	const expected = `${shows}, so a label belongs to the part that composes this one`;
	return [{ row: wanted.part, check: 'example', viewport, expected, seen: ownTextSeen(own) }];
}
