/** One recorded revision of a part, newest first; unknown measurements stay absent. */
export interface PartHistoryEntry {
	id: string;
	revision: string;
	label: string;
	at: string | null;
	bytes?: number;
	comments?: number;
	current: boolean;
}

/** One line of a text diff between two revisions. */
export interface DiffLine {
	kind: 'add' | 'del' | 'same';
	text: string;
}

/** The revision pieces a part may know; every piece is optional. */
export interface PartRevisionPieces {
	branch?: string;
	commit?: string;
	version?: string;
}
