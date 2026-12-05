// @harness-uid u_5o4fw4qyxo
/** An approved plan review: who approved it, Daniel himself or Chief of Staff by the pilot rule. */
export interface PlanDecision {
	item: string;
	question: string;
	answeredBy: string;
	rule: 'daniel' | 'pilot';
}
