// @harness-uid u_gmranfbwnx
/** One finished pointer gesture: how far it moved and how long it took. */
export interface SwipeGesture {
	/** Horizontal travel in CSS pixels; negative when the finger moved left. */
	dx: number;
	/** Vertical travel in CSS pixels; negative when the finger moved up. */
	dy: number;
	/** Time from pointer down to pointer up in milliseconds. */
	ms: number;
}

/** Which neighbour column a swipe asks for: a left swipe shows the next column. */
export type SwipeDirection = 'next' | 'previous';
