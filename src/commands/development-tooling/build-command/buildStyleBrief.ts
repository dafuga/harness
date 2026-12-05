// @harness-uid u_kw7hf3onif
import { hex } from './buildColourTokens';
import type { ContractRow, PartRows } from './buildPartRows.types';
import type { ColourToken, StyleFacts } from './part-tester/partStyle.types';
import { styleWords } from './part-tester/partStyleWords';
import { exactType } from './part-tester/partTypeWords';
import { typeAsked, typeFails } from './buildTypeBrief';

const most = 10;
const clip = (value: string) => (value.length > 48 ? value.slice(0, 45) + '...' : value);
const label = (row: ContractRow) =>
	`${row.kind === 'text' ? 'text' : row.role} "${clip(row.value)}" (${row.id})`;
const area = (row: ContractRow) => row.box.width * row.box.height;
const painted = (row: ContractRow) => Number(row.look?.style?.width !== undefined);

const head = 'Style, read from the approved design by script and judged by the shared tester:';
const judged = (type: string) =>
	`The tester reads the same values from the built part and fails a difference: colours within 6 of 255 a channel, a border where the design has one and none where it has none (width within 1px), corners square, pill or within 2px, padding within 2px, text size within 1px, ${type}, a painted box within 2px or 4 percent of its size.`;
const tokens =
	'Use the --hx-* design token specified for each colour; never write a literal colour.';
/** A contract that read the typography exactly is told what of it fails; an older one as it was. */
const rule = (exact: boolean) =>
	exact
		? `${judged(typeFails)} ${typeAsked} ${tokens}`
		: `${judged('bold (600 or more) against regular')} ${tokens}`;

/**
 * Pure: what a part is told of the style values the shared tester judges, in plain words: the
 * exact colours, border, corners, padding and text of the part itself and of the element behind
 * each row. The part comes first, then painted boxes before bare text, the smallest first, and
 * a long list is cut so the brief stays small. Nothing when the design gave no style fact.
 */
const fieldRule =
	'A placeholder is judged on its colour (::placeholder, opacity 1), a ring on its width within 1px and its colour: draw the ring as a box-shadow that only spreads (0 0 0 <width>), never as a border or an outline.';
const hasField = (style?: StyleFacts) => Boolean(style?.placeholder ?? style?.ring);

/** Pure: what the worker is told of each field the artboard draws with the focus in it. */
const focusBrief = (rows: PartRows) =>
	rows.rows
		.filter((row) => row.look?.focused)
		.map(
			(row) =>
				`The design draws ${label(row)} with the focus in it: what it shows only while focused (a ring, another border) belongs under :focus, and the tester focuses the field before it reads and pictures it. The browser's own focus outline is read and pictured too: write \`outline: none\` on the focused field unless the style above names an outline.`
		);

export function styleBrief(rows: PartRows): string[] {
	const styled = rows.rows
		.filter((row) => row.look?.style)
		.sort((one, other) => painted(other) - painted(one) || area(one) - area(other));
	const lines = [
		...(rows.style ? [`- this part (${rows.style.id}): ${styleWords(rows.style)}`] : []),
		...styled.map((row) => `- ${label(row)}: ${styleWords(row.look!.style!)}`)
	];
	if (!lines.length) return [...colourBrief(rows.colours), ...focusBrief(rows)];
	const cut = lines.length - most;
	const more = cut > 0 ? [`- and ${cut} more elements, judged the same way`] : [];
	const drawn = [rows.style, ...styled.map((row) => row.look?.style)];
	const exact = drawn.some((style) => style && exactType(style));
	const rules = drawn.some(hasField) ? `${rule(exact)} ${fieldRule}` : rule(exact);
	const style = `${head}\n${[...lines.slice(0, most), ...more].join('\n')}\n${rules}`;
	return [style, ...colourBrief(rows.colours), ...focusBrief(rows)];
}

function colourLine({ use, colour, token, replacement, share }: ColourToken) {
	if (!token) return `- ${use} ${hex(colour)}: no theme token has this value`;
	// A see-through ring is written as the design writes it: a share of its token on transparent.
	if (share) return `- ${use}: color-mix(in srgb, var(${token}) ${share}%, transparent)`;
	const board = replacement ? ` (board ${hex(colour)})` : '';
	return `- ${use}: var(${token}) = ${hex(replacement ?? colour)}${board}`;
}

export function colourBrief(colours: ColourToken[] = []): string[] {
	if (!colours.length) return [];
	const said =
		'Colours of this part, each as its exact or nearby same-role theme token. Write the token; never a literal colour, and never another token of a like hue:';
	return [`${said}\n${colours.slice(0, 16).map(colourLine).join('\n')}`];
}
