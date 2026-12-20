import type { TrackerSyncAuth } from '../../../../tracker-hub/src/lib/projects-sessions/auth/trackerSyncAuth';
import type {
	ModelRouteDecision,
	ModelStatusRouteDeps
} from '../../../../tracker-hub/src/lib/projects-sessions/model-status';

export type ModelPolicyReceiptStatus = 'applied' | 'rejected' | 'unconfirmed';

export interface ModelPolicyReceipt {
	version: number;
	hash: string;
	operation: string;
	node: string;
	generation?: number;
	status: ModelPolicyReceiptStatus;
	authorization: string;
}

export interface ExpectedModelPolicyDelivery {
	version: number;
	hash: string;
	operation: string;
	node: string;
	generation?: number;
}

export interface ModelPolicyReceiptCheck {
	ok: boolean;
	state: ModelPolicyReceiptStatus;
	status: 200 | 400 | 401 | 409;
	error?: string;
	version?: number;
	hash?: string;
	verified: boolean;
}

export type ModelRouteOutcome =
	| { ok: true; decision: ModelRouteDecision; fallback: boolean; exhausted: readonly string[] }
	| { ok: false; status: 400 | 404 | 503; error: string; exhausted?: readonly string[] };

export interface ModelsServerDeps extends ModelStatusRouteDeps {
	auth: TrackerSyncAuth;
	adminToken?: string;
}

export interface ModelsServeInput {
	request: Request;
	peer: string;
	body: string;
}
