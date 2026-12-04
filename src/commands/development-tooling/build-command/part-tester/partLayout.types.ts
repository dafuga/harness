// @harness-uid u_kw7hf3onif
import type { WantedRow } from './partVisibility.types';

/** A shared layout part a part must use: its plan name and the shared component's file. */
export interface UsedLayout {
	name: string;
	target: string;
}

/**
 * A shared layout part as the page is searched for it: its rows, and the scoped style classes
 * its own elements carry wherever it is rendered. Without a scoped style it has no mark.
 */
export interface LayoutMark extends UsedLayout {
	marks: string[];
	rows: WantedRow[];
	/** Checked at the phone viewport rather than desktop (e.g. PhoneTabBar). */
	phoneOnly?: boolean;
	/** Bottom edge of a phone artboard that a shared layout touches. */
	bottom?: number;
}

/** One row of a layout part that the page draws outside the shared component. */
export interface CopiedRow {
	row: string;
	/** Where the copy is: the element that draws it and its place on the page. */
	where: string;
}

/** What the page shows of one layout part outside the shared component's own elements. */
export interface LayoutCopy {
	name: string;
	target: string;
	rows: number;
	/** The component's own elements could be told by their scoped style class. */
	marked: boolean;
	copies: CopiedRow[];
	edge?: { expected: number; seen: number | null };
}
