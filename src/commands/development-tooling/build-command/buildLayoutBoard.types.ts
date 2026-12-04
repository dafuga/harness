// @harness-uid u_kw7hf3onif
import type { LayoutView } from './buildLayout.types';
import type { DesignElement } from './designElement.types';
import type { ElementLooks } from './designLook.types';

/**
 * Another artboard than the desktop one, read for the layout parts the plan draws on it (a
 * phone tab bar): its own design tree and looks at its own size, or why it was not read.
 */
export type LayoutBoard =
	| {
			/** Its place among the approved design's artboards; 0 is the desktop one. */
			index: number;
			/** The name its markup is saved under beside the plan's rows. */
			file: string;
			html?: string;
			viewport: LayoutView;
			elements: DesignElement[];
			looks: ElementLooks;
	  }
	| { index: number; reason: string };

/** The artboards read beside the desktop one. */
export interface LayoutBoards {
	boards?: LayoutBoard[];
}
