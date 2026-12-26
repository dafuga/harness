import { ModelStatusConflictError } from './ModelStatusConflictError';
import type {
	ModelStatusPublishInput,
	ModelStatusPublishResult,
	ModelStatusRecord,
	ModelStatusRoutingConfig,
	ModelStatusTaskTable,
	VersionRow
} from './modelStatus.types';

const modelStatusSchemaSql = `
CREATE TABLE IF NOT EXISTS model_status_versions(
	version INTEGER PRIMARY KEY,
	set_at INTEGER NOT NULL,
	updated_by TEXT NOT NULL,
	hash TEXT NOT NULL,
	operation TEXT NOT NULL UNIQUE,
	table_json TEXT NOT NULL,
	routing_json TEXT
);
CREATE TABLE IF NOT EXISTS model_status_ops(
	operation TEXT PRIMARY KEY,
	version INTEGER NOT NULL,
	recorded_at INTEGER NOT NULL
);
`;

function rowToRecord(row: VersionRow): ModelStatusRecord {
	const routing = row.routing_json
		? (JSON.parse(row.routing_json) as ModelStatusRoutingConfig)
		: undefined;
	return {
		version: Number(row.version),
		set_at: Number(row.set_at),
		updated_by: String(row.updated_by),
		hash: String(row.hash),
		operation: String(row.operation),
		table: JSON.parse(String(row.table_json)) as ModelStatusTaskTable,
		...(routing ? { routing } : {})
	};
}

function computeContentHash(
	table: ModelStatusTaskTable,
	routing?: ModelStatusRoutingConfig
): string {
	const raw = JSON.stringify({ table, routing: routing ?? null });
	let hash = 2166136261;
	for (let index = 0; index < raw.length; index++) {
		hash ^= raw.charCodeAt(index);
		hash = Math.imul(hash, 16777619);
	}
	return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function assertMonotonic(
	current: ModelStatusRecord | undefined,
	input: ModelStatusPublishInput
): number {
	const currentVersion = current?.version ?? 0;
	if (input.expected_version !== undefined && input.expected_version !== currentVersion) {
		throw new ModelStatusConflictError(
			`expected version ${input.expected_version}, current is ${currentVersion}`
		);
	}
	const nextVersion = input.version ?? currentVersion + 1;
	if (nextVersion <= currentVersion) {
		throw new ModelStatusConflictError(
			`stale version ${nextVersion}; current is ${currentVersion}`
		);
	}
	if (current && input.set_at <= current.set_at) {
		throw new ModelStatusConflictError(
			`stale set_at ${input.set_at}; current is ${current.set_at}`
		);
	}
	return nextVersion;
}

/** Authoritative SQLite store for versioned model-status and routing data inside the DO. */
export class ModelStatusSqlStore {
	readonly #storage: DurableObjectStorage;
	readonly #sql: SqlStorage;
	readonly #now: () => number;

	constructor(storage: DurableObjectStorage, now: () => number = Date.now) {
		this.#storage = storage;
		this.#sql = storage.sql;
		this.#now = now;
		this.#storage.transactionSync(() => {
			this.#sql.exec(modelStatusSchemaSql);
		});
	}

	current(): ModelStatusRecord | undefined {
		const rows = this.#sql
			.exec<VersionRow>(
				`SELECT version, set_at, updated_by, hash, operation, table_json, routing_json
				 FROM model_status_versions ORDER BY version DESC LIMIT 1`
			)
			.toArray();
		return rows[0] ? rowToRecord(rows[0]) : undefined;
	}

	version(versionNumber: number): ModelStatusRecord | undefined {
		const rows = this.#sql
			.exec<VersionRow>(
				`SELECT version, set_at, updated_by, hash, operation, table_json, routing_json
				 FROM model_status_versions WHERE version = ?`,
				versionNumber
			)
			.toArray();
		return rows[0] ? rowToRecord(rows[0]) : undefined;
	}

	publish(input: ModelStatusPublishInput, updatedBy: string): ModelStatusPublishResult {
		return this.#storage.transactionSync(() => {
			const replayed = this.findOperation(input.operation);
			if (replayed) return { ok: true, replayed: true, record: replayed };
			const current = this.current();
			const nextVersion = assertMonotonic(current, input);
			const hash = computeContentHash(input.table, input.routing);
			const record: ModelStatusRecord = {
				version: nextVersion,
				set_at: input.set_at,
				updated_by: updatedBy,
				hash,
				operation: input.operation,
				table: input.table,
				...(input.routing ? { routing: input.routing } : {})
			};
			this.insertRecord(record);
			return { ok: true, replayed: false, record };
		});
	}

	/** Policy fragment sent in GET /sync/pull due_policy so native spokes converge automatically. */
	duePolicyFragment(): {
		task_table?: Pick<ModelStatusRecord, 'table' | 'set_at' | 'version' | 'hash' | 'operation'>;
	} {
		const latest = this.current();
		if (!latest) return {};
		const { table, set_at, version, hash, operation } = latest;
		return { task_table: { table, set_at, version, hash, operation } };
	}

	private findOperation(operation: string): ModelStatusRecord | undefined {
		const row = this.#sql
			.exec<{
				version: number;
			}>('SELECT version FROM model_status_ops WHERE operation = ?', operation)
			.toArray()[0];
		return row ? this.version(Number(row.version)) : undefined;
	}

	private insertRecord(record: ModelStatusRecord): void {
		this.#sql.exec(
			`INSERT INTO model_status_versions(version, set_at, updated_by, hash, operation, table_json, routing_json)
			 VALUES (?, ?, ?, ?, ?, ?, ?)`,
			record.version,
			record.set_at,
			record.updated_by,
			record.hash,
			record.operation,
			JSON.stringify(record.table),
			record.routing ? JSON.stringify(record.routing) : null
		);
		this.#sql.exec(
			'INSERT INTO model_status_ops(operation, version, recorded_at) VALUES (?, ?, ?)',
			record.operation,
			record.version,
			this.#now()
		);
	}
}
