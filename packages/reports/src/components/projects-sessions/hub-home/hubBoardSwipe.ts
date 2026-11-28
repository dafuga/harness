// @harness-uid u_gmranfbwnx
import type { SwipeDirection, SwipeGesture } from './hubBoardSwipe.types';

/** @pure The direction a finished gesture asks for, or null when it was not a swipe. */
export function swipeDirection(gesture: SwipeGesture): SwipeDirection | null {
	throw new Error(`swipeDirection is not built yet (${gesture.dx})`);
}

/** @pure The column a swipe moves to from the current one, or null when there is none. */
export function swipeColumn<T extends string>(
	columns: readonly T[],
	current: T,
	gesture: SwipeGesture
): T | null {
	throw new Error(`swipeColumn is not built yet (${columns.length} ${current} ${gesture.dx})`);
}
