// @harness-uid u_cldfllbqta
import type { TrackerHubOperation } from '../TrackerHubSyncService.types';
import { CloudFallbackFenceError } from './CloudFallbackFenceError';

const hlcPattern = /^\d{15}-\d{6}-(.+)$/;

/** Enforces the native Tracker node-scoped operation rule so a cloud spoke cannot forge another node's ops. */
export function validateSpokeOps(
	operations: readonly TrackerHubOperation[],
	scopedNode: string
): void {
	if (!scopedNode.trim()) {
		throw new CloudFallbackFenceError(403, 'invalid-spoke-op', 'spoke node identity is required');
	}
	for (const op of operations) {
		const suffix = hlcPattern.exec(op.hlc)?.[1];
		const validNode = op.node === scopedNode && op.op_id === op.hlc && suffix === scopedNode;
		const validIds =
			op.item_id.trim().length > 0 && typeof op.fields === 'object' && op.fields !== null;
		if (!validNode || !validIds) {
			throw new CloudFallbackFenceError(
				403,
				'invalid-spoke-op',
				`operation ${op.op_id} does not belong to spoke ${scopedNode}`
			);
		}
	}
}
