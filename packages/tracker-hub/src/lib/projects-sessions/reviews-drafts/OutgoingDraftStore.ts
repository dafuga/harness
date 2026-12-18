import type {
	OutgoingDraft,
	OutgoingDraftReceipt,
	OutgoingDraftSendResult,
	OutgoingMessage
} from './outgoingDraft.types';
import type {
	DraftRow,
	DraftVersionStamp,
	NewDraftRecord,
	UpdateRowSpec
} from './OutgoingDraftStore.types';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS outgoing_drafts (
	id TEXT PRIMARY KEY NOT NULL,
	item_id TEXT NOT NULL,
	conversation_id TEXT NOT NULL,
	created_by TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	message_json TEXT NOT NULL,
	approved_sha256 TEXT NOT NULL,
	revision INTEGER NOT NULL DEFAULT 1,
	status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'sent', 'discarded')),
	delivery TEXT NOT NULL DEFAULT 'idle' CHECK(delivery IN ('idle', 'sending', 'failed', 'unconfirmed')),
	updated_by TEXT NOT NULL,
	updated_at INTEGER NOT NULL,
	receipt_json TEXT,
	attempt TEXT
);
CREATE INDEX IF NOT EXISTS outgoing_drafts_conversation
	ON outgoing_drafts(conversation_id, created_at DESC, id DESC);
`;

const SELECT_FIELDS =
	'id, item_id, conversation_id, created_by, created_at, message_json, approved_sha256, revision, status, delivery, updated_by, updated_at, receipt_json';
const ACTIONABLE = "status = 'draft' AND delivery IN ('idle', 'failed')";

/** Initialize the outgoing_drafts SQLite table inside Durable Object storage. */
export function initializeOutgoingDrafts(sql: SqlStorage): void {
	sql.exec(SCHEMA_SQL);
}

/** Durable Object SQLite repository for outgoing drafts and atomic send reservations. */
export class OutgoingDraftStore {
	readonly #sql: SqlStorage;

	constructor(sql: SqlStorage) {
		this.#sql = sql;
		initializeOutgoingDrafts(sql);
	}

	itemExists(itemId: string): boolean {
		const row = this.#sql
			.exec<{ state: string }>('SELECT state FROM items WHERE id = ?', itemId)
			.toArray()[0];
		if (!row) return false;
		const state = JSON.parse(row.state) as Record<string, unknown>;
		return state.deleted !== 1 && state.deleted !== true;
	}

	create(r: NewDraftRecord): OutgoingDraft {
		const row = this.#sql
			.exec<DraftRow>(
				`INSERT INTO outgoing_drafts
				(id, item_id, conversation_id, created_by, created_at, message_json, approved_sha256, updated_by, updated_at)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING ${SELECT_FIELDS}`,
				r.id,
				r.itemId,
				r.conversationId,
				r.by,
				r.at,
				r.messageJson,
				r.approvedSha256,
				r.by,
				r.at
			)
			.one();
		return mapRow(row);
	}

	find(id: string): OutgoingDraft | undefined {
		const row = this.#sql
			.exec<DraftRow>(`SELECT ${SELECT_FIELDS} FROM outgoing_drafts WHERE id = ?`, id)
			.toArray()[0];
		return row ? mapRow(row) : undefined;
	}

	findByPrefix(prefix: string, by?: string): OutgoingDraft[] {
		const rows = this.#sql
			.exec<DraftRow>(
				`SELECT ${SELECT_FIELDS} FROM outgoing_drafts
				WHERE id LIKE ? AND (? IS NULL OR created_by = ?)
				ORDER BY created_at DESC, id DESC LIMIT 2`,
				`${prefix}%`,
				by ?? null,
				by ?? null
			)
			.toArray();
		return rows.map(mapRow);
	}

	list(conversationId: string, limit = 100, by?: string): OutgoingDraft[] {
		const rows = this.#sql
			.exec<DraftRow>(
				`SELECT ${SELECT_FIELDS} FROM outgoing_drafts
				WHERE conversation_id = ? AND (? IS NULL OR created_by = ?)
				ORDER BY created_at DESC, id DESC LIMIT ?`,
				conversationId,
				by ?? null,
				by ?? null,
				limit
			)
			.toArray();
		return rows.map(mapRow);
	}

	edit(stamp: DraftVersionStamp, messageJson: string, approvedSha256: string) {
		return runUpdateRow(this.#sql, {
			stamp,
			updates:
				"message_json = ?, approved_sha256 = ?, revision = revision + 1, delivery = 'idle', attempt = NULL",
			setBindings: [messageJson, approvedSha256],
			whereClause: ACTIONABLE
		});
	}

	discard(stamp: DraftVersionStamp) {
		return runUpdateRow(this.#sql, {
			stamp,
			updates: "status = 'discarded', delivery = 'idle', attempt = NULL",
			setBindings: [],
			whereClause: ACTIONABLE
		});
	}

	reserve(stamp: DraftVersionStamp, attempt: string, expectedSha256: string) {
		return runUpdateRow(this.#sql, {
			stamp,
			updates: "delivery = 'sending', attempt = ?",
			setBindings: [attempt],
			whereClause: `${ACTIONABLE} AND approved_sha256 = ?`,
			whereBindings: [expectedSha256]
		});
	}

	finish(stamp: DraftVersionStamp & { attempt: string }, result: OutgoingDraftSendResult) {
		const sent = result.kind === 'sent';
		return runUpdateRow(this.#sql, {
			stamp,
			updates: 'status = ?, delivery = ?, receipt_json = ?, revision = revision + ?',
			setBindings: [
				sent ? 'sent' : 'draft',
				sent ? 'idle' : result.kind,
				sent ? JSON.stringify(result.receipt) : null,
				result.kind === 'failed' ? 1 : 0
			],
			whereClause: "status = 'draft' AND delivery IN ('sending', 'unconfirmed') AND attempt = ?",
			whereBindings: [stamp.attempt]
		});
	}
}

function runUpdateRow(sql: SqlStorage, spec: UpdateRowSpec): OutgoingDraft | undefined {
	const row = sql
		.exec<DraftRow>(
			`UPDATE outgoing_drafts SET ${spec.updates}, updated_by = ?, updated_at = ?
			WHERE id = ? AND revision = ? AND ${spec.whereClause} RETURNING ${SELECT_FIELDS}`,
			...spec.setBindings,
			spec.stamp.by,
			spec.stamp.at,
			spec.stamp.id,
			spec.stamp.revision,
			...(spec.whereBindings ?? [])
		)
		.toArray()[0];
	return row ? mapRow(row) : undefined;
}

function mapRow(row: DraftRow): OutgoingDraft {
	return {
		id: row.id,
		itemId: row.item_id,
		conversationId: row.conversation_id,
		by: row.created_by,
		at: Number(row.created_at),
		message: JSON.parse(row.message_json) as OutgoingMessage,
		approvedSha256: row.approved_sha256,
		revision: Number(row.revision),
		status: row.status,
		delivery: row.delivery,
		updatedBy: row.updated_by,
		updatedAt: Number(row.updated_at),
		receipt: row.receipt_json ? (JSON.parse(row.receipt_json) as OutgoingDraftReceipt) : null
	};
}
