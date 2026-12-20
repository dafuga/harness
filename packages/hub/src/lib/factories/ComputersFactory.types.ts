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
	| 'COMPUTER_PAUSED'
	| 'PAUSE_NOT_DELIVERED'
	| 'COMPUTER_OFFLINE';

export interface ComputerLoadMetrics {
	cpu: number | null;
	memory: number | null;
	disk: number | null;
}

export interface ComputerWorkloadPart {
	id: string;
	role?: string;
	status?: string;
}

export interface ComputerTestSlots {
	used: number;
	limit: number | null;
}

export interface ComputerProjectionRow {
	id: string;
	project: string | null;
	status: ComputerStatusLabel;
	mode: ComputerOperatingMode;
	revision: number;
	online: boolean;
	lastSeenAt: number | null;
	load: ComputerLoadMetrics;
	activeAgents: number;
	activeTests: number;
	testSlots: ComputerTestSlots;
	testParts: readonly ComputerWorkloadPart[];
	timersOwned: readonly string[];
}

export interface ComputerWorkloadSummary {
	computerId: string;
	activeAgents: number;
	activeTests: number;
	testSlotsLabel: string;
	testParts: readonly ComputerWorkloadPart[];
	timersOwned: readonly string[];
}

export interface ComputerCard {
	id: string;
	project: string | null;
	status: ComputerStatusLabel;
	statusLabel: string;
	mode: ComputerOperatingMode;
	revision: number;
	online: boolean;
	takesWork: boolean;
	lastSeenAt: number | null;
	load: ComputerLoadMetrics;
	workload: ComputerWorkloadSummary;
	availableActions: readonly ComputerModeAction[];
	warningMetrics: readonly ('cpu' | 'memory' | 'disk')[];
}

export interface ComputerModeIntent {
	computerId: string;
	project: string;
	mode: ComputerModeAction;
	revision: number;
	requestId: string;
}

export interface ComputerModeDecisionSuccess {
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

export interface ComputerModeDecisionFailure {
	ok: false;
	status: number;
	code: ComputerModeErrorCode;
	error: string;
	mode?: ComputerOperatingMode;
	revision?: number;
	idempotentReplay?: boolean;
}

export type ComputerModeDecision = ComputerModeDecisionSuccess | ComputerModeDecisionFailure;

export interface ComputersListResult {
	ok: boolean;
	computers: ComputerCard[];
	counts: Record<ComputerStatusLabel, number>;
	error?: { code: ComputerModeErrorCode; message: string };
}

export interface ComputersClientOptions {
	fetcher?: typeof fetch;
	baseUrl?: string;
	createRequestId?: () => string;
}
