// @harness-uid u_cldfllbqta
import type { CloudFallbackErrorCode } from '../CloudFallbackQueueService.types';

/** Domain error raised when a cloud fallback fence, lease, or reconciliation rule is violated. */
export class CloudFallbackFenceError extends Error {
	constructor(
		readonly status: number,
		readonly code: CloudFallbackErrorCode,
		message: string
	) {
		super(message);
		this.name = 'CloudFallbackFenceError';
	}
}
