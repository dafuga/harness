// @harness-uid u_gmranfbwnx
import type { SwipeDirection, SwipeGesture } from './hubBoardSwipe.types';

/** Least sideways travel in CSS pixels that counts as a swipe; exactly this distance counts. */
export const SWIPE_MIN_DISTANCE = 56;

/** Longest allowed gesture in milliseconds; exactly this duration counts. */
export const SWIPE_MAX_MS = 700;

/** Sideways travel must be at least this many times the vertical travel. */
export const SWIPE_MIN_RATIO = 2;

function isUsableGesture(gesture: SwipeGesture): boolean {
	return (
		Number.isFinite(gesture.dx) &&
		Number.isFinite(gesture.dy) &&
		Number.isFinite(gesture.ms) &&
		gesture.ms >= 0
	);
}

/** @pure The direction a finished gesture asks for, or null when it was not a swipe. */
export function swipeDirection(gesture: SwipeGesture): SwipeDirection | null {
	if (!isUsableGesture(gesture)) {
		return null;
	}
	const across = Math.abs(gesture.dx);
	if (across < SWIPE_MIN_DISTANCE || gesture.ms > SWIPE_MAX_MS) {
		return null;
	}
	if (across < SWIPE_MIN_RATIO * Math.abs(gesture.dy)) {
		return null;
	}
	return gesture.dx < 0 ? 'next' : 'previous';
}

/** @pure The column a swipe moves to from the current one, or null when there is none. */
export function swipeColumn<T extends string>(
	columns: readonly T[],
	current: T,
	gesture: SwipeGesture
): T | null {
	const direction = swipeDirection(gesture);
	if (direction === null) {
		return null;
	}
	const index = columns.indexOf(current);
	if (index === -1) {
		return null;
	}
	const target = direction === 'next' ? index + 1 : index - 1;
	if (target < 0 || target >= columns.length) {
		return null;
	}
	return columns.at(target) ?? null;
}
