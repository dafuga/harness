// @harness-uid u_cldfllbqta
import type {
	CloudFallbackActivationInput,
	CloudFallbackLease,
	CloudFallbackState
} from '../CloudFallbackQueueService.types';
import { CloudFallbackFenceError } from './CloudFallbackFenceError';

export function assertCanActivateFallback(
	current: CloudFallbackState,
	input: CloudFallbackActivationInput,
	offlineGraceMs: number
): void {
	if (input.dbId !== current.dbId) {
		throw new CloudFallbackFenceError(
			409,
			'db-id-mismatch',
			'fallback dbId does not match primary'
		);
	}
	if (input.expectedEpoch !== current.epoch) {
		throw new CloudFallbackFenceError(409, 'stale-hub-epoch', 'activation epoch is stale');
	}
	const offlineEnough =
		input.primaryStopped || (input.primaryHeartbeatAgeMs ?? 0) >= offlineGraceMs;
	if (!offlineEnough) {
		throw new CloudFallbackFenceError(
			409,
			'primary-still-active',
			'primary hub is still reachable'
		);
	}
	if (!input.fenceRecorded) {
		throw new CloudFallbackFenceError(
			409,
			'missing-fence-proof',
			'primary hub must be fenced against restarting before fallback activates'
		);
	}
}

export function assertActiveCloudLease(lease: CloudFallbackLease, now: number): void {
	if (lease.revoked) {
		throw new CloudFallbackFenceError(403, 'lease-revoked', 'cloud spoke lease has been revoked');
	}
	if (now >= lease.expiresAt) {
		throw new CloudFallbackFenceError(401, 'lease-expired', 'cloud spoke lease has expired');
	}
}

export function assertCanReconcilePrimary(
	current: CloudFallbackState,
	primaryDbId: string,
	expectedEpoch: number
): void {
	if (current.mode !== 'cloud-fallback') {
		throw new CloudFallbackFenceError(409, 'fallback-not-active', 'no active cloud fallback');
	}
	if (primaryDbId !== current.dbId) {
		throw new CloudFallbackFenceError(409, 'db-id-mismatch', 'primary store dbId mismatch');
	}
	if (expectedEpoch !== current.epoch) {
		throw new CloudFallbackFenceError(409, 'stale-hub-epoch', 'reconciliation epoch is stale');
	}
}
