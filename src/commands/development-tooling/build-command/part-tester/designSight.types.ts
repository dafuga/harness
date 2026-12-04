// @harness-uid u_kw7hf3onif
import type { SeenIcon } from './partIcon.types';
import type { StyleFacts } from './partStyle.types';
import type { Edges } from './partVisibility.types';

/** One text or control an artboard shows; a control has a role and its accessible name as text. */
export interface DesignSeen {
	role?: string;
	text: string;
	edges: Edges;
	/** A text: how its element sets it (size, weight, tracking, line height) and its line pieces. */
	style?: StyleFacts;
}

/** Everything a person can see and reach in an artboard, texts first, each in document order. */
export interface DesignSight {
	texts: DesignSeen[];
	controls: DesignSeen[];
	/** Every icon it draws whose outline could be read, with the words drawn with it. */
	icons?: SeenIcon[];
}
