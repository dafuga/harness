// @harness-uid u_kw7hf3onif
/** Left, top, right and bottom edges in page pixels. */
export type Edges = [number, number, number, number];

/** One piece of text in the page, with why a person cannot see it ('' when they can). */
export interface SeenText {
	text: string;
	hidden: string;
	edges: Edges | null;
}

/** One control in the page, by its role and accessible name. */
export interface SeenControl {
	role: string;
	name: string;
	hidden: string;
	edges: Edges | null;
}

/** What the page shows for one wanted text or control. */
export interface Sighting {
	ok: boolean;
	seen: string;
	edges: Edges | null;
	/** How many times the page shows it: order is judged only for what is shown once. */
	count: number;
}

export interface WantedRow {
	kind: 'text' | 'control';
	role?: string;
	value: string;
}

/** The page's answer for a list of rows and a list of loose values. */
export interface PageSight {
	rows: Sighting[];
	/** Per value: 'text' when shown as text, 'name' when it names a control, '' when neither. */
	values: string[];
	/** The box around everything the part rendered. */
	built: Edges | null;
	/** Every text of the part a person can see, in page order. */
	texts: string[];
}
