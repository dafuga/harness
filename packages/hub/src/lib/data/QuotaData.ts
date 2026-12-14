import type { HomeSubscription } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { FleetQuotaUsageEntry } from '../../../../../src/utils/projects-sessions/trackerQuotaUsage.types';

export interface ReadQuotaResult {
	quota: HomeSubscription[] | null;
	quotaUsage: FleetQuotaUsageEntry[] | null;
	syncedAt: number | null;
}

export class QuotaReadError extends Error {
	readonly code = 'D1_READ_FAILED';
	constructor(message: string) {
		super(message);
	}
}

export async function readOwnerQuota(db: D1Database, ownerId: string): Promise<ReadQuotaResult> {
	try {
		const row = await db
			.prepare(
				'SELECT quota_json, quota_usage_json, synced_at FROM hub_quota WHERE owner_id = ?'
			)
			.bind(ownerId)
			.first<{
				quota_json: string | null;
				quota_usage_json: string | null;
				synced_at: number;
			}>();
		if (!row) return { quota: null, quotaUsage: null, syncedAt: null };
		return {
			quota: row.quota_json ? (JSON.parse(row.quota_json) as HomeSubscription[]) : null,
			quotaUsage: row.quota_usage_json
				? (JSON.parse(row.quota_usage_json) as FleetQuotaUsageEntry[])
				: null,
			syncedAt: row.synced_at
		};
	} catch (cause) {
		throw new QuotaReadError(cause instanceof Error ? cause.message : String(cause));
	}
}
