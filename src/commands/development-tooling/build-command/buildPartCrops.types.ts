// @harness-uid u_kw7hf3onif
import type { DesignElement } from './buildPartRows.types';

/** One element of the plan's design tree, as far as finding a page's region needs it. */
export type TreeNode = Pick<DesignElement, 'id' | 'parent' | 'rect'>;
