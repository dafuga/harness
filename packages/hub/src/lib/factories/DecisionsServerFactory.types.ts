import type { TrackerSyncAuth } from '../../../../tracker-hub/src/lib/projects-sessions/auth/trackerSyncAuth';
import type { ChiefAlertsService } from '../../../../tracker-hub/src/lib/projects-sessions/chief/ChiefAlertsService';

export type DecisionDeliveryStatus = 'sent' | 'failed' | 'unconfirmed';

export interface DecisionDeliveryReceipt {
	idempotencyKey: string;
	node: string;
	generation: number;
	status: DecisionDeliveryStatus;
	webhookUrl?: string;
	authorization: string;
}

export interface ExpectedDecisionDelivery {
	rowId: string;
	node: string;
	generation: number;
}

export interface DecisionReceiptCheck {
	ok: boolean;
	state: DecisionDeliveryStatus | 'held';
	status: 200 | 400 | 401 | 409;
	error?: string;
	rowId?: string;
	generation?: number;
	verified: boolean;
}

export interface DecisionsServerDeps {
	chief: ChiefAlertsService;
	auth: TrackerSyncAuth;
	allowedPeers: readonly string[];
	now?: () => number;
}

export interface DecisionsServeInput {
	request: Request;
	peer: string;
	body: string;
}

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
