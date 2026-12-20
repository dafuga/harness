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
