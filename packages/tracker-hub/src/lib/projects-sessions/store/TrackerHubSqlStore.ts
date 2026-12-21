import type {
	TrackerHubImportOp,
	TrackerHubImportStatus,
	TrackerHubJournalEntry,
	TrackerHubMetaEntry,
	TrackerHubOperation,
	TrackerHubStore
} from '../../../models/projects-sessions/TrackerHub.types';
import { isStaleSampleAt, readReportedWorkload } from '../protocol/computerModeSample';
import { reconcileDrainingComputerSql } from '../protocol/computerModeStore';
import { applyItemProjection } from './applyItemProjection';
import { importJournalOps, importMetaRows, readImportStatus } from './trackerHubImport';
import { initializeTrackerHub } from './trackerHubSchema';
import type { StoredOpRow } from './TrackerHubSqlStore.types';
import {
	importRemoteRuns,
	readLatestMachines,
	readRunHistoryFor,
	recordMachineSample
} from './trackerHubTelemetry';

/** SQLite-backed Durable Object store for the authoritative Tracker journal and state. */
export class TrackerHubSqlStore implements TrackerHubStore {
	readonly node: string;
	#dbId: string;
	readonly #storage: DurableObjectStorage;
	readonly #sql: SqlStorage;
	readonly #listeners = new Set<() => void>();
	readonly #now: () => number;

	constructor(
		storage: DurableObjectStorage,
		options: { node?: string; dbId?: string; now?: () => number } = {}
	) {
		this.#storage = storage;
		this.#sql = storage.sql;
		this.#now = options.now ?? Date.now;
		this.node = options.node || 'cloudflare-hub';
		this.#dbId = initializeTrackerHub(storage, options.dbId, this.#now());
	}

	get dbId(): string {
		return this.#dbId;
	}

	maxSeq(): number {
		const row = this.#sql
			.exec<{ seq: number }>('SELECT coalesce(max(seq), 0) AS seq FROM ops')
			.one();
		return Number(row.seq);
	}

	opsSince(since: number, limit: number): readonly TrackerHubJournalEntry[] {
		const rows = this.#sql
			.exec<StoredOpRow>(
				'SELECT seq, op_id, item_id, fields, hlc, node, actor FROM ops WHERE seq > ? ORDER BY seq LIMIT ?',
				since,
				limit
			)
			.toArray();
		return rows.map((row) => ({
			seq: Number(row.seq),
			op_id: row.op_id,
			item_id: row.item_id,
			fields: JSON.parse(row.fields) as Record<string, unknown>,
			hlc: row.hlc,
			node: row.node,
			...(row.actor ? { actor: row.actor } : {})
		}));
	}

	applyOps(operations: readonly TrackerHubOperation[]): number {
		const applied = this.#storage.transactionSync(() => {
			let count = 0;
			for (const operation of operations) {
				if (insertJournalOperation(this.#sql, operation, this.#now())) count++;
			}
			return count;
		});
		if (applied > 0) for (const listener of [...this.#listeners]) listener();
		return applied;
	}

	importMeta(rows: readonly TrackerHubMetaEntry[]): number {
		const result = importMetaRows(this.#storage, this.#sql, rows);
		if (result.dbId) this.#dbId = result.dbId;
		return result.imported;
	}

	importOps(operations: readonly TrackerHubImportOp[]): number {
		const applied = importJournalOps(this.#storage, this.#sql, operations, this.#now());
		if (applied > 0) for (const listener of [...this.#listeners]) listener();
		return applied;
	}

	importStatus(): TrackerHubImportStatus {
		return readImportStatus(this.#sql, this.#dbId);
	}

	revokeKey(fingerprint: string): void {
		this.#sql.exec(
			'INSERT OR IGNORE INTO revoked_keys(fingerprint, revoked_at) VALUES (?, ?)',
			fingerprint,
			this.#now()
		);
	}

	isRevoked(fingerprint: string): boolean {
		const found = this.#sql.exec('SELECT 1 FROM revoked_keys WHERE fingerprint = ?', fingerprint);
		return found.toArray().length > 0;
	}

	subscribe(listener: () => void): () => void {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	}

	recordMachine(sample: Readonly<Record<string, unknown>> & { node: string }): void {
		recordMachineAndReconcile(this.#storage, this.#sql, sample, this.#now());
	}

	latestMachines(): readonly unknown[] {
		return readLatestMachines(this.#sql);
	}

	importRuns(node: string, runs: readonly unknown[]): void {
		importRemoteRuns(this.#storage, node, runs, this.#now());
	}

	runHistoryFor(node: string): readonly unknown[] {
		return readRunHistoryFor(this.#sql, node);
	}
}

export function insertJournalOperation(
	sql: SqlStorage,
	operation: TrackerHubOperation,
	now: number
): boolean {
	const exists = sql.exec('SELECT 1 FROM ops WHERE op_id = ?', operation.op_id).toArray().length;
	if (exists > 0) return false;
	const actor = operation.actor && operation.actor.trim() ? operation.actor.trim() : null;
	sql.exec(
		`INSERT INTO ops(op_id, item_id, fields, hlc, node, received_at, actor)
		 VALUES (?, ?, ?, ?, ?, ?, ?)`,
		operation.op_id,
		operation.item_id,
		JSON.stringify(operation.fields),
		operation.hlc,
		String(operation.node),
		now,
		actor
	);
	applyItemProjection(sql, operation);
	return true;
}

function recordMachineAndReconcile(
	storage: DurableObjectStorage,
	sql: SqlStorage,
	sample: Readonly<Record<string, unknown>> & { node: string },
	now: number
): void {
	storage.transactionSync(() => {
		const previous = sql
			.exec<{ sample: string }>('SELECT sample FROM machines WHERE node = ?', sample.node)
			.toArray()[0]?.sample;
		recordMachineSample(sql, sample, now);
		const workload = readReportedWorkload(sample);
		if (!workload || isStaleSampleAt(previous, sample)) return;
		reconcileDrainingComputerSql(sql, {
			computerId: sample.node,
			activeAgents: workload.activeAgents,
			activeTests: workload.activeTests,
			now
		});
	});
}
