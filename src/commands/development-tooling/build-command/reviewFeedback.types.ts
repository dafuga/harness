// @harness-uid u_kw7hf3onif
export type ReviewKind = 'design' | 'plan';

export interface ReviewQuery {
	kind: ReviewKind;
	name: string;
	itemId?: string;
}

export interface ReviewFeedback {
	item: string;
	question: string;
	/** Daniel's review words, kept unchanged. */
	feedback: string;
	canvas?: string;
	previousCommit?: string;
}

export interface ReviewedBoard {
	file: string;
	html: string;
}

export interface ReviewItemSnapshot {
	id: string;
	title?: string;
	project?: string | null;
	resolved?: boolean | number;
	needs_daniel?: boolean | number;
	answered_by?: string | null;
	answer?: string | null;
	question?: string | null;
	attachments?: { kind: string; url?: string }[];
	planning?: { artifacts?: Record<string, unknown> } | null;
}
