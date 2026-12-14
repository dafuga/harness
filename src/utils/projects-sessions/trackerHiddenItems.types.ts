// @harness-uid u_qtbgjffeqx
/** One item that no Hub page may show or name. */
export interface TrackerHiddenItem {
	id: string;
	/** Null when it has none, or when a shown item has the same one, which makes it public. */
	title: string | null;
	/** False when it is hidden only for being deleted or ignored. */
	secret: boolean;
}

/** The fields that decide whether an item is hidden, as a Tracker row or its JSON has them. */
export interface TrackerHiddenRow {
	id: string;
	title?: string | null;
	status?: string | null;
	agent?: string | null;
	project?: string | null;
	parent?: string | null;
	deleted?: number | string | boolean | null;
	sensitive?: number | string | boolean | null;
}
