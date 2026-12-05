// @harness-uid u_kw7hf3onif
import type { DesignCanvasData } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import type { Publication } from './designCanvasPublish.types';

/** Runs one tracker command and returns its output; `answers` are the exit codes that are replies. */
export type DesignTrackerCall = (args: string[], answers?: number[]) => Promise<string>;

export interface TrackerRow {
	id: string;
	title: string;
}

export interface ReviewAsk {
	name: string;
	/** The item the review is asked on; the page's own review item when not given. */
	item?: string;
	canvas: DesignCanvasData;
	source: Publication;
	/** What was drawn and what it cost, kept on the item. */
	note: string;
}
