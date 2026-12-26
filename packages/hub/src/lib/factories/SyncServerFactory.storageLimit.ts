import {
	checkNonOwnerSyncReserve,
	isSyncOwner,
	nonOwnerSyncStorage,
	resolveNonOwnerSyncLimit,
	settleNonOwnerSyncReserve
} from './SyncServerFactory';
import type { SyncCall } from '../../routes/api/sync/syncPolicy.types';
import type {
	SyncStorageHold,
	SyncStorageQuotaResult,
	SyncStorageRelease,
	SyncStorageReservation
} from './SyncServerFactory.storageLimit.types';
import { syncProblem } from '../../routes/api/sync/syncHttp';

const POOL_KEY = 'non-owner';
const encoder = new TextEncoder();

export const SHARED_SYNC_STORAGE_LIMIT_MESSAGE =
	'Shared sync storage limit reached. Your data was not stored and no charge was made.';

export function utf8Bytes(text: string): number {
	return encoder.encode(text).byteLength;
}

export async function readNonOwnerSyncBytes(db: D1Database): Promise<number> {
	const row = await db
		.prepare('SELECT used_bytes FROM sync_non_owner_storage_usage WHERE pool_key = ?')
		.bind(POOL_KEY)
		.first<{ used_bytes: number }>();
	return row?.used_bytes ?? 0;
}

export async function reserveNonOwnerSyncBytes({
	db,
	bytes,
	limit,
	now
}: SyncStorageReservation): Promise<SyncStorageQuotaResult> {
	await db
		.prepare(
			`INSERT OR IGNORE INTO sync_non_owner_storage_usage (pool_key, used_bytes, updated_at)
			 VALUES (?, 0, ?)`
		)
		.bind(POOL_KEY, now)
		.run();
	const updated = await db
		.prepare(
			`UPDATE sync_non_owner_storage_usage
			 SET used_bytes = used_bytes + ?, updated_at = ?
			 WHERE pool_key = ? AND used_bytes + ? <= ?`
		)
		.bind(bytes, now, POOL_KEY, bytes, limit)
		.run();
	const usedBytes = await readNonOwnerSyncBytes(db);
	return { allowed: updated.meta.changes === 1, usedBytes };
}

export async function releaseNonOwnerSyncBytes({
	db,
	bytes,
	now
}: SyncStorageRelease): Promise<void> {
	if (bytes <= 0) return;
	await db
		.prepare(
			`UPDATE sync_non_owner_storage_usage
			 SET used_bytes = MAX(0, used_bytes - ?), updated_at = ?
			 WHERE pool_key = ?`
		)
		.bind(bytes, now, POOL_KEY)
		.run();
}

/** Reserves non-owner sync storage bytes before writing; the owner is never limited by this pool. */
export async function holdNonOwnerSyncBytes(
	call: SyncCall,
	bytes: number
): Promise<SyncStorageHold | Response> {
	if (isSyncOwner(call.account, call.deps.ownerId)) return { held: 0 };
	const limit = resolveNonOwnerSyncLimit(call.deps.nonOwnerStorageLimitBytes);
	if (limit === null) return syncProblem(503, 'unavailable');
	if (bytes <= 0) return { held: 0 };
	if (!nonOwnerSyncStorage.amount(bytes)) return syncProblem(413, 'too-large');
	const quota = await reserveNonOwnerSyncBytes({
		db: call.deps.db,
		bytes,
		limit,
		now: call.deps.now
	});
	if (!checkNonOwnerSyncReserve(bytes, quota, limit)) {
		return syncProblem(507, 'storage-limit-reached', {
			message: SHARED_SYNC_STORAGE_LIMIT_MESSAGE,
			limitBytes: limit,
			usedBytes: quota.usedBytes,
			remainingBytes: Math.max(0, limit - quota.usedBytes)
		});
	}
	return { held: bytes };
}

/** Settles a non-owner storage hold after a write, releasing any unused or unstored bytes. */
export async function settleNonOwnerSyncHold(
	call: SyncCall,
	held: number,
	actual: number
): Promise<void> {
	if (held <= 0) return;
	const settled = settleNonOwnerSyncReserve(held, actual);
	if (settled.kind === 'settle' && settled.unused > 0) {
		await releaseNonOwnerSyncBytes({
			db: call.deps.db,
			bytes: settled.unused,
			now: call.deps.now
		});
	}
}

/** Releases reclaimed bytes when a non-owner replaces an object with a smaller revision. */
export async function releaseNonOwnerSyncDelta(call: SyncCall, freedBytes: number): Promise<void> {
	if (isSyncOwner(call.account, call.deps.ownerId) || freedBytes <= 0) return;
	await releaseNonOwnerSyncBytes({ db: call.deps.db, bytes: freedBytes, now: call.deps.now });
}
