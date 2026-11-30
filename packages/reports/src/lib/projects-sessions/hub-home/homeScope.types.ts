/** Whether a task, ask, agent or reminder belongs to the owner's work or personal life. */
export type HomeArea = 'work' | 'personal';

/** What the Work, Personal, Both switch shows. */
export type HomeScope = HomeArea | 'both';

/** Anything the switch can filter. A row from an older publisher has no area and counts as work. */
export interface HomeAreaRow {
	area?: HomeArea;
}

/** How many rows of each area a list holds, whatever the switch shows. */
export interface HomeAreaCounts {
	work: number;
	personal: number;
}
