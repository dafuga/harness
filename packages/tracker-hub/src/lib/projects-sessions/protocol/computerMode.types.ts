export type ComputerOperatingMode = 'active' | 'draining' | 'paused';

export type ComputerModeAction = 'pause' | 'drain' | 'resume';

export type ComputerStatusLabel = 'online' | 'draining' | 'paused' | 'offline';

export type ComputerModeErrorCode =
	| 'REVOKED_KEY'
	| 'UNAUTHORIZED'
	| 'UNKNOWN_COMPUTER'
	| 'INVALID_REQUEST'
	| 'IDEMPOTENCY_CONFLICT'
	| 'REVISION_CONFLICT'
	| 'COMPUTER_DRAINING'
	| 'COMPUTER_PAUSED';

export interface ComputerModeRequest {
	computerId: string;
	project: string;
	mode: ComputerModeAction;
	revision: number;
	requestId: string;
}

export interface ComputerModeCaller {
	verified: 'node' | 'shared' | 'admin';
	key: string;
	actor?: string;
	projects?: readonly string[];
	hosts?: readonly string[];
}

export interface ComputerModeSuccess {
	ok: true;
	computerId: string;
	project: string;
	mode: ComputerOperatingMode;
	previousMode: ComputerOperatingMode;
	revision: number;
	idempotentReplay: boolean;
	acceptedForDelivery: true;
	requestId: string;
}

export interface ComputerModeFailure {
	ok: false;
	status: 400 | 401 | 403 | 404 | 409;
	code: ComputerModeErrorCode;
	error: string;
	mode?: ComputerOperatingMode;
	revision?: number;
	idempotentReplay?: boolean;
}

export type ComputerModeDecision = ComputerModeSuccess | ComputerModeFailure;

export interface ComputerWorkloadPart {
	id: string;
	role?: string;
	status?: string;
}

export interface ComputerProjectionRow {
	id: string;
	project: string | null;
	status: ComputerStatusLabel;
	mode: ComputerOperatingMode;
	revision: number;
	online: boolean;
	lastSeenAt: number | null;
	load: {
		cpu: number | null;
		memory: number | null;
		disk: number | null;
	};
	activeAgents: number;
	activeTests: number;
	testSlots: {
		used: number;
		limit: number | null;
	};
	testParts: readonly ComputerWorkloadPart[];
	timersOwned: readonly string[];
}

export interface ComputerWorkAdmission {
	allowed: boolean;
	mode: ComputerOperatingMode;
	code?: 'COMPUTER_DRAINING' | 'COMPUTER_PAUSED';
}

export interface ComputerModeStoreDeps {
	storage: DurableObjectStorage;
	isRevoked: (key: string) => boolean;
	now?: () => number;
	offlineThresholdMs?: number;
}

export interface ComputerModeHttpRequest {
	method: string;
	path: string;
	query?: URLSearchParams;
	body?: string;
	caller?: ComputerModeCaller;
}

export type MachineSampleRow = {
	node: string;
	sample: string;
	updated_at: number;
};

export type StoredModeSummary = {
	computer_id: string;
	project: string;
	mode: ComputerOperatingMode;
	revision: number;
};

export type JobOwnerRow = {
	job: string;
	holder: string;
};

export type ReceiptRow = {
	payload_hash: string;
	decision_json: string;
};

export interface ParsedComputerWorkload {
	activeAgents: number;
	activeTests: number;
	testLimit: number | null;
	testParts: readonly ComputerWorkloadPart[];
}
