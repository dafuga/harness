/** Host-owned identity and database, never taken from the question body. */
export interface DecisionScope {
	actor: string;
	authorizedScope: string;
}

export interface DecisionKey extends DecisionScope {
	questionId: string;
	correlationId: string;
}

export interface DecisionQuestion extends DecisionKey {
	text: string;
	submittedAt: number;
}

export type ChiefReview = DecisionKey &
	(
		| { mode: 'approved' }
		| { mode: 'answered'; answer: string }
		| { mode: 'review' | 'chief-only' | 'away'; alertedAt?: number }
	);

export interface DecisionInput extends DecisionScope {
	correlationId: string;
	question: DecisionQuestion;
	chiefReview: ChiefReview | null;
	now: number;
}

export interface DecisionIntent extends DecisionKey {
	action: 'answer' | 'publish';
	operationId: string;
}

export interface DecisionReceipt extends DecisionIntent {
	trusted: true;
	applied: true;
}

export type DecisionPlan =
	| { typedIntent: DecisionIntent }
	| { held: 'CHIEF_OF_STAFF_AWAY' | 'QUIET_HOURS'; alertChief: boolean }
	| { error: 'OUT_OF_SCOPE' | 'MISSING_CORRELATION_ID' | 'EMPTY_QUESTION' };
