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
