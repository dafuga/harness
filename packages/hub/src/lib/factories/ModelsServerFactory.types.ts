import type {
	ModelPolicyReceiptFields,
	ModelRouteDecision,
	ModelStatusRouteDeps
} from '../../../../tracker-hub/src/lib/projects-sessions/model-status';
import type { ComputerKeys } from './signedComputer.types';

export type {
	ExpectedModelPolicyDelivery,
	ModelPolicyReceiptCheck,
	ModelPolicyReceiptStatus
} from '../../../../tracker-hub/src/lib/projects-sessions/model-status';

/** The signed receipt as it travels: its fields and the signature over them. */
export interface ModelPolicyReceipt extends ModelPolicyReceiptFields {
	authorization: string;
}

export type ModelRouteOutcome =
	| { ok: true; decision: ModelRouteDecision; fallback: boolean; exhausted: readonly string[] }
	| { ok: false; status: 400 | 404 | 503; error: string; exhausted?: readonly string[] };

export interface ModelsServerDeps extends ModelStatusRouteDeps, ComputerKeys {
	adminToken?: string;
}

export interface ModelsServeInput {
	request: Request;
	peer: string;
	body: string;
}
