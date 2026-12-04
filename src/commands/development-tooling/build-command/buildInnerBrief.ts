// @harness-uid u_kw7hf3onif
import type { PartRows } from './buildPartRows.types';
import { innerReach, innerWords } from './part-tester/pictureInner';

const head =
	'Place, measured on the design crop by script and judged by the shared tester on the built picture:';

/**
 * Pure: what a part is told of where its text and icons sit inside its one painted box: the
 * box, the block, its alignment in words, and how far the tester lets an edge of it move.
 * Nothing for a part whose contract states no such place.
 */
export function innerBrief({ inner, box }: Pick<PartRows, 'inner' | 'box'>): string[] {
	if (!inner) return [];
	const { width, height, x, y } = inner.box;
	const [across, down] = innerReach(box ?? inner.box).map(Math.floor);
	return [
		[
			head,
			`- the painted box ${width}x${height} px at ${x},${y} of this part holds its text and icons ${innerWords(inner)}`,
			`The tester finds the same block in the built picture at the desktop size and fails one with an edge more than ${across}px to the side or ${down}px up or down of this: left-aligned, centred and right-aligned content are three different looks. The phone artboard may place it otherwise; that is judged on the phone rows alone.`
		].join('\n')
	];
}
