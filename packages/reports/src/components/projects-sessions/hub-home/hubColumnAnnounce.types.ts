// @harness-uid u_ljcjhsfijb
/** What a screen reader hears after the board shows another column. */
export interface ColumnAnnouncementInput {
	label: string;
	/** 1-based place of the column on the board. */
	position: number;
	total: number;
	/** Every task in the column, listed or not. */
	count: number;
	/** Tasks in the column that wait on Daniel. */
	needsYou?: number;
	/** Cards drawn before "Show more"; undefined when all are drawn. */
	shown?: number;
}
