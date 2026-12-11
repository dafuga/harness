// @harness-uid u_kw7hf3onif
import type { DesignBox } from '../buildPartRows.types';

/** How large a part's frame, its own box in the design, is drawn: in the plan, or here. */
export type FrameSize = Pick<DesignBox, 'width' | 'height'>;

/**
 * How the design picture a built part is held against was cut out of this computer's render:
 * at the plan's box, as the page is; at the part's own box here; or at its own box here and
 * then brought to the plan's size around the one place the part leaves open.
 */
export type FrameCut = 'plan' | 'here' | 'open';
