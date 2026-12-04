// @harness-uid u_zpj4ld67lf
import type {
	CosExitClassification,
	CosExitFailureMode,
	CosExitReceipt,
	CosIntentionalStopMarker,
	CosLiveSessionState,
	CosSessionIdentity
} from '../CosExitReceiptService.types';
import { sanitizeCosReceiptText } from './cosExitReceiptSanitize';

const stopMarkerWindowMs = 15 * 60_000;

export function processDroppedInPane(prev: CosSessionIdentity, next: CosSessionIdentity): boolean {
	return (
		prev.paneId === next.paneId &&
		prev.panePid === next.panePid &&
		prev.claudePid !== null &&
		next.claudePid === null
	);
}

export function mergeCosIdentity(
	prev: CosSessionIdentity,
	next: CosSessionIdentity
): CosSessionIdentity {
	return {
		socket: next.socket || prev.socket,
		serverPid: next.serverPid ?? prev.serverPid,
		sessionCreatedAt: next.sessionCreatedAt ?? prev.sessionCreatedAt,
		paneId: next.paneId ?? prev.paneId,
		panePid: next.panePid ?? prev.panePid,
		claudePid: prev.claudePid ?? next.claudePid,
		currentCommand: next.currentCommand ?? prev.currentCommand
	};
}

export function classifyCosExit(
	marker: CosIntentionalStopMarker | null,
	input: { sessionName: string; panePid: number | null; now: number }
): { classification: CosExitClassification; stopReason: string | null; consumed: boolean } {
	if (marker?.sessionName !== input.sessionName) {
		return { classification: 'unexpected_disappearance', stopReason: null, consumed: false };
	}
	const fresh = input.now - marker.at <= stopMarkerWindowMs && marker.at <= input.now + 5_000;
	const pidMatches = marker.panePid === null || marker.panePid === input.panePid;
	if (!fresh || !pidMatches) {
		return { classification: 'unexpected_disappearance', stopReason: null, consumed: true };
	}
	return {
		classification: marker.kind === 'handoff' ? 'intentional_handoff' : 'intentional_stop',
		stopReason: sanitizeCosReceiptText(marker.reason, 160),
		consumed: true
	};
}

export function buildCosExitReceipt(input: {
	host: string;
	sessionName: string;
	live: CosLiveSessionState;
	identity: CosSessionIdentity;
	failureMode: CosExitFailureMode;
	exitStatus: number | null;
	exitSignal: number | null;
	deadAt: number | null;
	classification: CosExitClassification;
	stopReason: string | null;
	now: number;
}): CosExitReceipt {
	return {
		version: 1,
		id: `cos-exit-${input.now}-${input.identity.panePid ?? 0}`,
		host: input.host,
		sessionName: input.sessionName,
		identity: input.identity,
		lastSeenAt: input.live.lastSeenAt,
		firstMissingAt: input.now,
		failureMode: input.failureMode,
		exitStatus: input.exitStatus,
		exitSignal: input.exitSignal,
		deadAt: input.deadAt,
		classification: input.classification,
		stopReason: input.stopReason,
		restart: { status: 'not_attempted', at: null, newIdentity: null, error: null },
		mirror: { status: 'pending', mirroredAt: null, attempts: 0, lastError: null }
	};
}
