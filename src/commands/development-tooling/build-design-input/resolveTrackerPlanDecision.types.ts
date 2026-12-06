// @harness-uid u_5o4fw4qyxo
/** An approved plan review: who approved it, Daniel himself or Chief of Staff by the pilot rule. */
export interface PlanDecision {
	item: string;
	question: string;
	answeredBy: string;
	rule: 'daniel' | 'pilot';
}

/**
 * Reads one `tracker show` record. It may return any JSON shape, or a promise of one; the
 * plan resolver validates it and treats anything else as unapproved.
 */
export type PlanTrackerReader = (id: string) => unknown;

export interface PlanReviewHistoryEntry {
	question?: string | null;
	answer?: string | null;
	answered_by?: string | null;
	resolved?: boolean | number | null;
	needs_daniel?: boolean | number | null;
	chief_review?:
		| string
		| { mode?: string | null; fields?: { question?: string | null } | null }
		| null;
	chief_answer?: string | null;
}

export interface PlanTrackerRecord {
	id: string;
	resolved?: boolean;
	needs_daniel?: boolean;
	answered_by?: string | null;
	answer?: string | null;
	question?: string | null;
	project?: string | null;
	history?: PlanReviewHistoryEntry[];
}

export interface PlanHistoryState {
	draft: string | null;
	published: string | null;
	approved: { answeredBy: string; rule: PlanDecision['rule'] } | null;
}
