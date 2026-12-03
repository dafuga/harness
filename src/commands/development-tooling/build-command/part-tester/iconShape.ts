// @harness-uid u_kw7hf3onif
import type { IconPoints } from './partIcon.types';

/**
 * Outlines nearer than this, in hundredths of the icon, are one icon to the look checks. The
 * same glyph of two icon sets lies 5 to 8 apart; a clock and a tick in a circle lie 20 apart.
 */
export const sameIcon = 12;

const pairs = (points: IconPoints) =>
	Array.from({ length: points.length >> 1 }, (_, at) => [points[at * 2], points[at * 2 + 1]]);

/** How far the point of one outline that is furthest from the other outline lies from it. */
const reach = (from: number[][], to: number[][]) =>
	Math.max(
		...from.map(([x, y]) =>
			Math.min(...to.map(([otherX, otherY]) => Math.hypot(x - otherX, y - otherY)))
		)
	);

/**
 * Pure: how far apart two icons are drawn, in hundredths of their size: the furthest any point
 * of either outline lies from the other, so one missing or extra stroke is a different icon.
 */
export function iconGap(one: IconPoints, other: IconPoints): number {
	const [here, there] = [pairs(one), pairs(other)];
	if (!here.length || !there.length) return 100;
	return Math.max(reach(here, there), reach(there, here));
}
