// @harness-uid u_kw7hf3onif
import { iconLines } from './buildIconBrief';
import type { ContractRow, PartRows, PhoneFacts, PhoneShare } from './buildPartRows.types';
import type { BuildPartKind } from './buildTask.types';
import { typeRule } from './buildTypeBrief';
import type { NarrowSize } from './designSizes';
import { phoneTypeWords } from './part-tester/partTypeWords';

const clip = (value: string) => (value.length > 48 ? value.slice(0, 45) + '...' : value);
const label = (row: ContractRow) =>
	`${row.kind === 'text' ? 'text' : row.role} "${clip(row.value)}"`;
const place = ({ box }: ContractRow) => `at ${box.x},${box.y}, ${box.width}x${box.height}px`;
/** How the phone artboard sets a text, when the contract stage read it: the values to write. */
const type = ({ look }: ContractRow) => (look?.style ? `: ${phoneTypeWords(look.style)}` : '');
/** The words a brief says of one narrow size: what its widths are called and where they apply. */
const screens: Record<NarrowSize, { title: string; widths: string }> = {
	phone: { title: 'Phone', widths: 'at widths up to 600px' },
	tablet: { title: 'Tablet', widths: 'at widths from 601px to 1100px' }
};
const typed = (size: NarrowSize) =>
	`Each text listed with a size is set at the ${size} size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there.`;
const sideways = (width = 390) =>
	`At ${width}px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.`;

/** Pure: how a narrow size's block opens: the page is the whole artboard, a section its share. */
function opening(kind: BuildPartKind, facts: PhoneFacts, size: NarrowSize): string {
	const { title, widths } = screens[size];
	const read = `${title}, read from the approved ${size} artboard by script and judged by the shared tester at ${facts.width}x${facts.height}:`;
	const shows =
		'not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):';
	if (kind === 'page') return `${read} there the page is that artboard, ${shows}`;
	const unit = kind === 'layout' ? 'layout part' : 'section';
	return facts.rows.length
		? `${read} there this ${unit} is its share of that artboard, ${shows}`
		: `${read} that artboard shows nothing of this ${unit}, so ${widths} the ${unit} shows nothing and takes no room.`;
}

/** Pure: the sections that draw rows of the page's narrow artboard, so it never draws them again. */
const drawnBySections = (size: NarrowSize, shares: PhoneShare[] = []) =>
	shares.length
		? [
				`These sections draw rows of it and were judged on them at the ${size} size before the page: compose each section there and never draw its rows again in the page:`,
				...shares.map((share) => `- ${share.part}: ${share.rows.join(', ')}`)
			]
		: [];

/** Pure: the desktop rows a narrow artboard leaves out, which the part hides there. */
function leftOut(rows: PartRows, facts: PhoneFacts, size: NarrowSize) {
	const left = rows.rows.filter(
		(row, index, all) =>
			facts.absent.includes(row.id) && all.findIndex((other) => other.id === row.id) === index
	);
	if (!left.length) return [];
	return [
		`It does not show these desktop rows, which the ${size} artboard leaves out (hide them ${screens[size].widths}):`,
		...left.map((row) => `- ${label(row)} (${row.id})`)
	];
}

/**
 * Pure: what a section or the page is told of a narrow size. Every one must fit the phone's width;
 * when the contract stage read that size's artboard the page is told its rows there, a section its
 * share of them, and both which of their desktop rows that artboard leaves out.
 */
export function narrowBrief(kind: BuildPartKind, rows: PartRows, size: NarrowSize): string[] {
	if (kind === 'component') return [];
	const facts = rows[size];
	if (!facts) return size === 'phone' ? [sideways()] : [];
	return [
		[
			opening(kind, facts, size),
			...facts.rows.map((row) => `- ${label(row)} (${row.id}) ${place(row)}${type(row)}`),
			...iconLines(facts.icons ?? [], rows.colours),
			...(facts.rows.some((row) => row.look?.style) ? [`${typed(size)} ${typeRule}`] : []),
			...leftOut(rows, facts, size),
			...drawnBySections(size, kind === 'page' ? facts.shares : undefined),
			sideways(size === 'phone' ? undefined : facts.width)
		].join('\n')
	];
}

export const phoneBrief = (kind: BuildPartKind, rows: PartRows) => narrowBrief(kind, rows, 'phone');
