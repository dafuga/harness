// @harness-uid u_jtookiejvj
export interface CosSessionIdentity {
	socket: string;
	serverPid: number | null;
	sessionCreatedAt: number | null;
	paneId: string | null;
	panePid: number | null;
	claudePid: number | null;
	currentCommand: string | null;
}

export type CosSessionProbe =
	| { status: 'alive'; identity: CosSessionIdentity }
	| {
			status: 'pane_dead';
			identity: CosSessionIdentity;
			exitStatus: number | null;
			exitSignal: number | null;
			deadAt: number | null;
	  }
	| { status: 'missing' };

export type CosExitFailureMode = 'process_only' | 'whole_tmux_loss';
export type CosExitClassification =
	| 'intentional_stop'
	| 'intentional_handoff'
	| 'unexpected_disappearance';
export type CosRestartStatus = 'not_attempted' | 'restarted' | 'failed' | 'manual_reopen';

export interface CosRestartResult {
	status: CosRestartStatus;
	at: number | null;
	newIdentity: CosSessionIdentity | null;
	error: string | null;
}

export interface CosMirrorStatus {
	status: 'pending' | 'mirrored';
	mirroredAt: number | null;
	attempts: number;
	lastError: string | null;
}

export interface CosExitReceipt {
	version: 1;
	id: string;
	host: string;
	sessionName: string;
	identity: CosSessionIdentity;
	lastSeenAt: number;
	firstMissingAt: number;
	failureMode: CosExitFailureMode;
	exitStatus: number | null;
	exitSignal: number | null;
	deadAt: number | null;
	classification: CosExitClassification;
	stopReason: string | null;
	restart: CosRestartResult;
	mirror: CosMirrorStatus;
}

export interface CosIntentionalStopMarker {
	version: 1;
	kind: 'stop' | 'handoff';
	sessionName: string;
	panePid: number | null;
	reason: string;
	at: number;
}

export interface CosLiveSessionState {
	identity: CosSessionIdentity;
	firstSeenAt: number;
	lastSeenAt: number;
}

export interface CosReceiptTrackerState {
	version: 1;
	sessionName: string;
	live: CosLiveSessionState | null;
	pendingRestartReceiptId: string | null;
}

export interface CosExitReceiptOptions {
	stateDirectory: string;
	host: string;
	sessionName?: string;
	probe: (signal: AbortSignal) => Promise<CosSessionProbe>;
	mirror?: (receipt: CosExitReceipt, signal: AbortSignal) => Promise<void>;
	restart?: (
		receipt: CosExitReceipt,
		signal: AbortSignal
	) => Promise<{ ok: boolean; error?: string }>;
	now?: () => number;
}

export interface CosExitRecordInput {
	failureMode: CosExitFailureMode;
	identity: CosSessionIdentity;
	exitStatus: number | null;
	exitSignal: number | null;
	deadAt: number | null;
	signal: AbortSignal;
}
