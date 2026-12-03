// @harness-uid u_kw7hf3onif
import type { designTree } from './buildDesignTree';
import type { ElementLooks, MovedElements } from './designLook.types';

/** What the artboard reading gives to find a row's style: the looks, the tree, and what moved. */
export interface StyleSource {
	looks: ElementLooks;
	tree: ReturnType<typeof designTree>;
	gone: MovedElements;
}
