// @harness-uid u_kw7hf3onif
import type { ContractRow, PartLookGap, PartRows, PartSurface } from './buildPartRows.types';
import { shapeBrief } from './buildShapeBrief';
import { hueName } from './part-tester/lookHue';
import type { PartIcon } from './part-tester/partIcon.types';

const clip = (value: string) => (value.length > 48 ? value.slice(0, 45) + '...' : value);
const label = (row: ContractRow) =>
	`${row.kind === 'text' ? 'text' : row.role} "${clip(row.value)}" (${row.id})`;

/** What is worth saying of one row: a struck text, a dashed or colour-filled control. */
function rowLine(row: ContractRow): string[] {
	const { struck, border, fill, paint } = row.look ?? {};
	const said = [
		paint?.length && `background var(${paint[0]})`,
		struck && 'struck through',
		border === 'dashed' && 'a dashed border',
		typeof fill === 'object' && `filled ${hueName(fill.hue)}`,
		border === 'dashed' && fill === 'none' && 'no colour fill'
	].filter(Boolean);
	return said.length ? [`- ${label(row)}: ${said.join(', ')}`] : [];
}

/** A design box in words: its rows are one stretch of the design tree, so first and last name it. */
function surfaceLine(rows: ContractRow[], surface: PartSurface) {
	const inside = rows.filter((row) => surface.rows.includes(row.id));
	const order = inside.sort((one, other) => Number(one.id.slice(1)) - Number(other.id.slice(1)));
	return `- one box (${surface.id}) around the ${surface.rows.length} rows from ${label(order[0])} to ${label(order.at(-1)!)}`;
}

/** One line for each icon to draw; icons drawn alike are told once, with how many more there are. */
function iconLines(icons: PartIcon[]): string[] {
	const first = icons.filter(
		({ mark }, at) => mark && icons.findIndex((o) => o.mark === mark) === at
	);
	return first.map(({ id, mark, by }) => {
		const more = icons.filter((other) => other.mark === mark).length - 1;
		const also = more ? ` and ${more} more like it` : '';
		return `- icon${by ? ` beside "${clip(by)}"` : ''} (${id})${also}: ${mark}`;
	});
}

const rule =
	'The tester fails a mismatch both ways: nothing else is struck or dashed, and a control the crop shows unfilled gets no strong colour. Rows of one box sit inside one border, shadow or background that holds no other row. Take each colour from the --hx-* token of its role (green: --hx-color-success, red: --hx-color-error, yellow: --hx-color-primary or --hx-color-warning, blue: --hx-color-info).';

const drawn =
	'Draw each icon listed with the shape of its markup, in any box and line width: another icon, or none, fails. A background given as var(--token) is painted with that token and no other.';

/**
 * Elements whose look was not read by script because their plan box moved on the artboard. The
 * build stops before such a part is briefed; a brief written all the same must not promise a pass.
 */
function unreadNote(unread: PartLookGap | undefined): string[] {
	if (!unread?.ids.length) return [];
	const scope = unread.crop
		? "this part's crop moved, so its look was not read by script"
		: `look was not read by script for ${unread.ids.join(', ')}`;
	return [
		`Look not read by script: ${scope} (${unread.why}). The shared tester fails this part until the page is planned again: a plan defect, not something you can fix in the part.`
	];
}

/**
 * Pure: what a part is told of the look the shared tester judges against the approved artboard,
 * in plain words. Nothing when the design gives it nothing struck, dashed, painted, boxed or unread.
 */
export function lookBrief(rows: PartRows): string[] {
	const filled = rows.rows.filter((row) => typeof row.look?.fill === 'object');
	const own = new Set(filled.map((row) => row.id));
	const lines = [
		...rows.rows.flatMap(rowLine),
		...(rows.struck ?? []).map(
			(text) => `- text "${clip(text.value)}" (${text.id}): struck through`
		),
		...(rows.paints ?? [])
			.filter((paint) => !own.has(paint.id))
			.map(
				({ id, hue, box }) => `- ${id}, about ${box.width}x${box.height}px: painted ${hueName(hue)}`
			),
		...(rows.surfaces ?? []).map((surface) => surfaceLine(rows.rows, surface)),
		...iconLines(rows.icons ?? []),
		...shapeBrief(rows.rows)
	];
	const head = 'Look, read from the approved design by script and judged by the shared tester:';
	const marked = Boolean(rows.icons?.length) || rows.rows.some((row) => row.look?.paint?.length);
	const read = lines.length
		? [`${head}\n${lines.join('\n')}\n${rule}${marked ? ` ${drawn}` : ''}`]
		: [];
	return [...read, ...unreadNote(rows.unread)];
}
