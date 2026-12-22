/** What a drawn part shows, read the same way from the prototype and from the app. */
export interface ShownContent {
	texts: string[];
	pictures: string[];
	/** The name of each icon, or 'icon' for one without a name. */
	icons: string[];
	counts: { name: string; count: number }[];
	values: number[];
	/** What is switched on, chosen or open, with the text it belongs to. */
	states: { name: string; on: string }[];
}

/** The same, with the texts of each repeated group still attached. */
export interface DrawnContent extends Omit<ShownContent, 'counts'> {
	groups: string[][];
}
