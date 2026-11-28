// @harness-uid u_2nx3v62rtk
import type { SwipeGesture } from './hubBoardSwipe.types';

/** Options of the swipeColumns action. */
export interface SwipeColumnsOptions {
	/** Called once per finished single-finger touch or pen gesture. */
	onswipe: (gesture: SwipeGesture) => void;
	/** False turns the action off without removing it, as on the desktop layout. Defaults to true. */
	enabled?: boolean;
	/** Clock in milliseconds; defaults to performance.now(). Tests pass a fake one. */
	now?: () => number;
}

/** What a Svelte action returns. */
export interface SwipeColumnsAction {
	update: (options: SwipeColumnsOptions) => void;
	destroy: () => void;
}
