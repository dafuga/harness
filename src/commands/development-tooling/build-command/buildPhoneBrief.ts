// @harness-uid u_kw7hf3onif
import type { ContractRow, PartRows } from './buildPartRows.types';
import type { BuildPartKind } from './buildTask.types';

const clip = (value: string) => (value.length > 48 ? value.slice(0, 45) + '...' : value);
const label = (row: ContractRow) =>
	`${row.kind === 'text' ? 'text' : row.role} "${clip(row.value)}"`;
const place = ({ box }: ContractRow) => `at ${box.x},${box.y}, ${box.width}x${box.height}px`;
const sideways =
	'At 390px wide nothing may be wider than the screen: the shared tester fails a section or page that scrolls sideways there.';

/**
 * Pure: what a section or the page is told of the phone size. Every one must fit the width; the
 * page whose phone artboard the contract stage read is told its rows there, and which desktop
 * rows that artboard leaves out.
 */
export function phoneBrief(kind: BuildPartKind, rows: PartRows): string[] {
	if (kind === 'component') return [];
	const facts = rows.phone;
	if (!facts) return [sideways];
	const left = rows.rows.filter(
		(row, index, all) =>
			facts.absent.includes(row.id) && all.findIndex((other) => other.id === row.id) === index
	);
	const size = `${facts.width}x${facts.height}`;
	return [
		[
			`Phone, read from the approved phone artboard by script and judged by the shared tester at ${size}: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):`,
			...facts.rows.map((row) => `- ${label(row)} (${row.id}) ${place(row)}`),
			...(left.length
				? [
						'It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):',
						...left.map((row) => `- ${label(row)} (${row.id})`)
					]
				: []),
			sideways
		].join('\n')
	];
}
