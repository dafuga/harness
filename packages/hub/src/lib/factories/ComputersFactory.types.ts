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

export interface ComputerLoadDetails {
	memoryUsedGb?: number | null;
	memoryTotalGb?: number | null;
	diskFreeGb?: number | null;
}

export interface ComputerSessionEntry {
	key: string;
	title: string;
	origin?: string | null;
	detail?: string | null;
	end?: string | null;
}

export interface ComputerWorkloadPart {
	id: string;
	role?: string;
	status?: string;
	detail?: string | null;
	end?: string | null;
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
	loadDetails?: ComputerLoadDetails;
	description?: string | null;
	seenLabel?: string | null;
	system?: string | null;
	reasons?: readonly string[];
	sessions?: readonly ComputerSessionEntry[];
	activeAgents: number;
	activeTests: number;
	testSlots: ComputerTestSlots;
	testParts: readonly ComputerWorkloadPart[];
	timersOwned: readonly string[];
}

export interface HomeComputerInput {
	name: string;
	status: 'ok' | 'busy' | 'overloaded' | 'offline';
	reasons?: readonly string[];
	agentCount?: number;
	testRunnerCount?: number;
	utilization?: { actual: { cpu: number | null; ram: number } };
	resources?: {
		ramAvailableMB?: number;
		ramTotalMB?: number;
		cores?: number;
		diskFreeGB?: number;
	};
	sessions?: readonly ComputerSessionEntry[];
}

export interface ComputerWorkloadSummary {
	computerId: string;
	activeAgents: number;
	activeTests: number;
	testSlots: ComputerTestSlots;
	testSlotsLabel: string;
	testParts: readonly ComputerWorkloadPart[];
	timersOwned: readonly string[];
	sessions: readonly ComputerSessionEntry[];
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
	loadDetails?: ComputerLoadDetails;
	description?: string | null;
	seenLabel?: string | null;
	system?: string | null;
	reasons?: readonly string[];
	leftCount: number;
	slotLine: string;
	canControl: boolean;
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

export interface ComputersListError {
	code: ComputerModeErrorCode;
	message: string;
	status?: number;
}

export interface ComputersListResult {
	ok: boolean;
	computers: ComputerCard[];
	counts: Record<ComputerStatusLabel, number>;
	error?: ComputersListError;
}

export interface ComputersClientOptions {
	fetcher?: typeof fetch;
	baseUrl?: string;
	createRequestId?: () => string;
}
