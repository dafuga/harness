// @harness-uid u_kw7hf3onif
import type { LayoutView } from './buildLayout.types';
import type { DesignBox } from './designElement.types';

/** The content slot of a shared layout part: where it renders the children a page passes it. */
export interface PartShell {
	/** `page-content` or `dialog-body`. */
	name: string;
	/** The slot on the artboard the part is measured in. */
	box: DesignBox;
	/** The plan gave the slot, or the build derived it from the plan's design tree. */
	from: 'plan' | 'derived';
}

/** A layout this part is rendered inside: it passes what it shows into that layout's slot. */
export interface PartInside {
	layout: string;
	slot: string;
}

/** What shared layout parts add to a part's rows. */
export interface ShellFields {
	/** A layout part with a slot: a shell, judged on its own region with a placeholder child. */
	shell?: PartShell;
	/** The layouts with a slot that this part composes. */
	inside?: PartInside[];
	/** The size the part is judged at when not the desktop one: a phone tab bar's. */
	view?: LayoutView;
	/** The part is drawn on another artboard: its saved markup and size, for the crop's proof. */
	board?: { html: string; viewport: LayoutView };
	/** A phone layout part whose row gave no size: judged at the phone artboard's. */
	phoneOnly?: true;
}
