import type { ModelPolicyReceiptCheck, ModelPolicyReceiptReport } from './modelPolicyReceipt.types';

const schemaSql = `
CREATE TABLE IF NOT EXISTS model_policy_receipts(
	node TEXT PRIMARY KEY,
	version INTEGER NOT NULL,
	state TEXT NOT NULL,
	would_accept INTEGER NOT NULL,
	reason TEXT,
	received_at INTEGER NOT NULL
);
`;

/** The latest receipt of each computer and the answer it would get. It decides nothing. */
export class ModelPolicyReceiptStore {
	readonly #sql: SqlStorage;

	constructor(storage: DurableObjectStorage) {
		this.#sql = storage.sql;
		this.#sql.exec(schemaSql);
	}

	/** `version` is the published version the receipt was compared with, 0 when none is. */
	record(node: string, version: number, check: ModelPolicyReceiptCheck, now: number): void {
		this.#sql.exec(
			`INSERT INTO model_policy_receipts(node, version, state, would_accept, reason, received_at)
			 VALUES (?, ?, ?, ?, ?, ?)
			 ON CONFLICT(node) DO UPDATE SET version = excluded.version, state = excluded.state,
			 would_accept = excluded.would_accept, reason = excluded.reason,
			 received_at = excluded.received_at`,
			node,
			version,
			check.state,
			check.verified ? 1 : 0,
			check.error ?? null,
			now
		);
	}

	list(): ModelPolicyReceiptReport[] {
		return this.#sql
			.exec<{
				node: string;
				version: number;
				state: string;
				would_accept: number;
				reason: string | null;
				received_at: number;
			}>(
				`SELECT node, version, state, would_accept, reason, received_at
				 FROM model_policy_receipts ORDER BY node`
			)
			.toArray()
			.map((row) => ({
				node: row.node,
				version: row.version,
				state: row.state as ModelPolicyReceiptReport['state'],
				would_accept: row.would_accept === 1,
				reason: row.reason,
				received_at: row.received_at
			}));
	}
}
