import { formatSnapshotId } from './BackupServerFactory.format';
import { readLatestBackupPointer, writeHubBackup } from './BackupServerFactory.writer';
import type { BackupRunnerOptions, BackupRunOutcome } from './backupInternal.types';
import type { TrackerBackupCadence } from './backupTypes';

export type { BackupRunnerOptions, BackupRunOutcome };

export const backupJobName = 'backup';

/**
 * Coordinates fenced hourly and daily R2 backups for a hub Durable Object.
 * Uses B1's per-job fence ('backup') so Mac and Worker never overlap or duplicate effects.
 */
export class TrackerBackupJobRunner {
	readonly #options: BackupRunnerOptions;
	readonly #now: () => number;

	constructor(options: BackupRunnerOptions) {
		this.#options = options;
		this.#now = options.now ?? Date.now;
	}

	/** Run a single cadence backup under the 'backup' job fence, rejecting stale/unowned runs. */
	async runCadence(cadence: TrackerBackupCadence): Promise<BackupRunOutcome> {
		const nowMs = this.#now();
		const snapshotId = formatSnapshotId(cadence, nowMs);
		const operation = `backup:${cadence}:${snapshotId}`;
		const acquired = await acquireBackupLease(this.#options, operation, nowMs);
		if (!acquired.allowed) {
			return {
				status: 'skipped',
				reason: acquired.reason ?? 'fence denied',
				generation: acquired.generation
			};
		}
		try {
			return await runFencedBackupWrite(this.#options, {
				cadence,
				snapshotId,
				operation,
				generation: acquired.generation,
				nowMs
			});
		} catch (error) {
			console.error('Tracker backup failed', cadence);
			throw error;
		} finally {
			await this.#options.fence.fence({
				job: backupJobName,
				action: 'release',
				holder: this.#options.holder,
				generation: acquired.generation,
				operation: `release:${operation}:${nowMs}`
			});
		}
	}

	/** Scheduled tick: takes an hourly snapshot and, at/after 03:30 UTC, a daily snapshot. */
	async tick(): Promise<{ hourly: BackupRunOutcome; daily?: BackupRunOutcome }> {
		const hourly = await this.runCadence('hourly');
		if (!isDailyWindow(this.#options, this.#now())) return { hourly };
		const daily = await this.runCadence('daily');
		return { hourly, daily };
	}

	/** Read the latest verified backup pointers for both cadences. */
	async status() {
		const prefix = this.#options.prefix ?? '';
		const [hourly, daily, fence] = await Promise.all([
			readLatestBackupPointer(this.#options.bucket, 'hourly', prefix),
			readLatestBackupPointer(this.#options.bucket, 'daily', prefix),
			this.#options.fence.status(backupJobName)
		]);
		return { ok: true as const, job: backupJobName, fence, hourly, daily };
	}
}

async function runFencedBackupWrite(
	options: BackupRunnerOptions,
	run: {
		cadence: TrackerBackupCadence;
		snapshotId: string;
		operation: string;
		generation: number;
		nowMs: number;
	}
): Promise<BackupRunOutcome> {
	const { fence, holder, storage, bucket, hub, prefix, retention } = options;
	const existing = await fence.fence({
		job: backupJobName,
		action: 'record',
		holder,
		generation: run.generation,
		operation: run.operation
	});
	if (existing.allowed && existing.reason === 'replayed' && existing.result) {
		return {
			status: 'replayed',
			operation: run.operation,
			priorResult: existing.result,
			generation: run.generation
		};
	}
	if (!existing.allowed) {
		return {
			status: 'skipped',
			reason: existing.reason ?? 'record denied',
			generation: run.generation
		};
	}
	const write = await writeHubBackup(storage, bucket, {
		cadence: run.cadence,
		hub,
		nowMs: run.nowMs,
		prefix,
		snapshotId: run.snapshotId,
		retention
	});
	await fence.fence({
		job: backupJobName,
		action: 'record',
		holder,
		generation: run.generation,
		operation: run.operation,
		result: JSON.stringify({ key: write.key, checksum: write.checksum, maxSeq: write.maxSeq })
	});
	return { status: 'completed', write, generation: run.generation };
}

async function acquireBackupLease(options: BackupRunnerOptions, operation: string, nowMs: number) {
	const status = await options.fence.status(backupJobName);
	const cursor = readHubCursor(options.storage);
	return options.fence.fence({
		job: backupJobName,
		action: 'acquire',
		holder: options.holder,
		generation: status.generation,
		operation: `acquire:${operation}:${nowMs}`,
		db_id: cursor.db_id,
		cursor: cursor.maxSeq
	});
}

function readHubCursor(storage: DurableObjectStorage): { db_id: string; maxSeq: number } {
	const { sql } = storage;
	const dbId =
		sql.exec<{ v: string }>("SELECT v FROM meta WHERE k = 'db_id'").toArray()[0]?.v ?? '';
	const maxSeq = Number(
		sql.exec<{ n: number }>('SELECT coalesce(max(seq), 0) AS n FROM ops').one().n
	);
	return { db_id: dbId, maxSeq };
}

function isDailyWindow(options: BackupRunnerOptions, nowMs: number): boolean {
	const date = new Date(nowMs);
	const hour = options.dailyHourUtc ?? 3;
	const minute = options.dailyMinuteUtc ?? 30;
	return date.getUTCHours() * 60 + date.getUTCMinutes() >= hour * 60 + minute;
}
