// @harness-uid u_kw7hf3onif
import type { PartShell } from '../buildLayoutRows.types';
import type { DesignBox } from '../buildPartRows.types';

/**
 * How a layout part with a content slot is rendered and judged: as the shell it is, the box
 * around its own region and its slot, with a placeholder child where the slot is.
 */
export interface ShellPlace {
	shell: PartShell;
	/** The box around the part's own region and its slot, on the artboard. */
	around: DesignBox;
	/** The part's own region inside that box, when the slot lies beside it: what is pictured. */
	own?: DesignBox;
	/** The slot inside the part's own box, when it lies in it: left out of the picture proof. */
	mask?: DesignBox;
}

/** What the tester saw of a layout's slot: where the placeholder child was rendered. */
export interface ShellSeen extends PartShell {
	/** The placeholder's box on the artboard; absent when the layout rendered no children. */
	seen?: DesignBox;
}
