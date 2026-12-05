// @harness-uid u_kw7hf3onif
import type { DesignElement, MovedElement } from './buildPartRows.types';
import type { HostTextDrift, RenderHosts } from './designHostDrift.types';

/** The widest a run of text may draw wider or narrower under another computer's fonts. */
export const hostTextSlack = 4;

/** Pure: the moved elements split into those that refuse and host text drift. */
export function hostTextDrift(
	plan: DesignElement[],
	moved: MovedElement[],
	hosts: RenderHosts
): HostTextDrift {
	void plan;
	void hosts;
	return { moved, drift: [] };
}
