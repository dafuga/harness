// @harness-uid u_kw7hf3onif
import type { MovedElement } from './buildPartRows.types';

/** Where a plan's rectangles were measured and where the artboard renders now. */
export interface RenderHosts {
	/** The computer the plan measured on; absent for a plan made before it was recorded. */
	plan?: string;
	here: string;
}

/** The moved elements that still refuse, and the text the other host's fonts only drew wider. */
export interface HostTextDrift {
	moved: MovedElement[];
	drift: MovedElement[];
}

/** What the reading records of text drift it allowed: both hosts and the elements. */
export interface HostDriftRead {
	plan: string;
	here: string;
	ids: string[];
}
