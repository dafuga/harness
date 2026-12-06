// @harness-uid u_kw7hf3onif
import { iconLines } from './buildIconBrief';
import type { ContractRow, PartRows, PhoneFacts, PhoneShare } from './buildPartRows.types';
import type { BuildPartKind } from './buildTask.types';
import { typeRule } from './buildTypeBrief';
import { phoneTypeWords } from './part-tester/partTypeWords';

const clip = (value: string) => (value.length > 48 ? value.slice(0, 45) + '...' : value);
const label = (row: ContractRow) =>
	`${row.kind === 'text' ? 'text' : row.role} "${clip(row.value)}"`;
const place = ({ box }: ContractRow) => `at ${box.x},${box.y}, ${box.width}x${box.height}px`;
/** How the phone artboard sets a text, when the contract stage read it: the values to write. */
const type = ({ look }: ContractRow) => (look?.style ? `: ${phoneTypeWords(look.style)}` : '');
const typed =
	'Each text listed with a size is set at the phone size exactly as written here, not as on the desktop: the shared tester reads the same values from the built part there.';
const sideways =
	'At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.';

/** Pure: how the phone block opens: the page is the whole artboard, a section its share of it. */
function opening(kind: BuildPartKind, facts: PhoneFacts): string {
	const read = `Phone, read from the approved phone artboard by script and judged by the shared tester at ${facts.width}x${facts.height}:`;
	const shows =
		'not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):';
	if (kind === 'page') return `${read} there the page is that artboard, ${shows}`;
	const unit = kind === 'layout' ? 'layout part' : 'section';
	return facts.rows.length
		? `${read} there this ${unit} is its share of that artboard, ${shows}`
		: `${read} that artboard shows nothing of this ${unit}, so at widths up to 600px the ${unit} shows nothing and takes no room.`;
}

/** Pure: the sections that draw rows of the page's phone artboard, so it never draws them again. */
const drawnBySections = (shares: PhoneShare[] = []) =>
	shares.length
		? [
				'These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:',
				...shares.map((share) => `- ${share.part}: ${share.rows.join(', ')}`)
			]
		: [];

/**
 * Pure: what a section or the page is told of the phone size. Every one must fit the width; when
 * the contract stage read the phone artboard the page is told its rows there, a section its
 * share of them, and both which of their desktop rows that artboard leaves out.
 */
export function phoneBrief(kind: BuildPartKind, rows: PartRows): string[] {
	if (kind === 'component') return [];
	const facts = rows.phone;
	if (!facts) return [sideways];
	const left = rows.rows.filter(
		(row, index, all) =>
			facts.absent.includes(row.id) && all.findIndex((other) => other.id === row.id) === index
	);
	return [
		[
			opening(kind, facts),
			...facts.rows.map((row) => `- ${label(row)} (${row.id}) ${place(row)}${type(row)}`),
			...iconLines(facts.icons ?? [], rows.colours),
			...(facts.rows.some((row) => row.look?.style) ? [`${typed} ${typeRule}`] : []),
			...(left.length
				? [
						'It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):',
						...left.map((row) => `- ${label(row)} (${row.id})`)
					]
				: []),
			...drawnBySections(kind === 'page' ? facts.shares : undefined),
			sideways
		].join('\n')
	];
}
