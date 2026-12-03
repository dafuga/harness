// @harness-uid u_kw7hf3onif
import type { Edges } from './partVisibility.types';

/** One text or control an artboard shows; a control has a role and its accessible name as text. */
export interface DesignSeen {
	role?: string;
	text: string;
	edges: Edges;
}

/** Everything a person can see and reach in an artboard, texts first, each in document order. */
export interface DesignSight {
	texts: DesignSeen[];
	controls: DesignSeen[];
}
