// @harness-uid u_kw7hf3onif
import type { ContractRow } from './buildPartRows.types';
import { smallBox } from './part-tester/partShapeChecks';

const clip = (value: string) => (value.length > 32 ? value.slice(0, 29) + '...' : value);
const shown = 6;

/** Text rows by the size the design draws them in, the largest first: one line for each size. */
function sizeLines(rows: ContractRow[]): string[] {
	const sizes = new Map<number, string[]>();
	for (const { look, value } of rows)
		if (look?.size) sizes.set(look.size, [...(sizes.get(look.size) ?? []), `"${clip(value)}"`]);
	return [...sizes]
		.sort(([one], [other]) => other - one)
		.map(([size, values]) => {
			const more = values.length > shown ? ` and ${values.length - shown} more` : '';
			return `- ${size}px text: ${[...new Set(values)].slice(0, shown).join(', ')}${more}`;
		});
}

/**
 * Pure: what a part is told of sizes the shared tester judges: each text's size, texts that stay
 * on one line, and the small boxes the design draws for controls such as a tick box.
 */
export function shapeBrief(rows: ContractRow[]): string[] {
	const boxes = rows.flatMap(({ id, role, value, look }) =>
		look?.shape && Math.max(look.shape.width, look.shape.height) <= smallBox
			? [
					`- ${role} "${clip(value)}" (${id}): its box is drawn ${look.shape.width}x${look.shape.height}px`
				]
			: []
	);
	const sizes = sizeLines(rows);
	const single = rows.some((row) => row.look?.lines === 1);
	return [
		...sizes,
		...boxes,
		...(sizes.length || boxes.length
			? [
					`- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent (the app's base styles pad every input and button and give inputs a minimum width: reset them on a small box)${single ? '; a text the design draws on one line is not wrapped (white-space: nowrap where it must)' : ''}`
				]
			: [])
	];
}
