// @harness-uid u_oxtbzn7fav
import type { BoardViewCard } from './hubHomeBoardView.types';

const estimatedCardHeight = 116;
const buffer = 320;

export function boardCardOffsets(
	cards: readonly BoardViewCard[],
	heights: ReadonlyMap<string, number>,
	gap: number
): number[] {
	const offsets = [0];
	for (const card of cards) {
		const height = heights.get(card.row.key) ?? estimatedCardHeight;
		offsets.push(offsets[offsets.length - 1] + height + gap);
	}
	return offsets;
}

export function boardCardWindow(
	offsets: readonly number[],
	top: number,
	height: number
): { start: number; end: number } {
	const count = offsets.length - 1;
	const first = offsets.findIndex((offset) => offset > top - buffer);
	const after = offsets.findIndex((offset) => offset >= top + height + buffer);
	return {
		start: first < 0 ? Math.max(0, count - 1) : Math.max(0, first - 1),
		end: after < 0 ? count : after
	};
}
