// @harness-uid u_2nx3v62rtk
import type { SwipeColumnsAction, SwipeColumnsOptions } from './swipeColumns.types';

/** Svelte action: report each finished single-finger touch or pen gesture on the node. */
export function swipeColumns(node: HTMLElement, options: SwipeColumnsOptions): SwipeColumnsAction {
	throw new Error(`swipeColumns is not built yet (${node.tagName} ${typeof options.onswipe})`);
}
