// @harness-uid u_tzqekyfiyf
import { randomUUID } from 'node:crypto';
import type {
	SqliteDatabase,
	SqliteStatement,
	SqliteValue
} from '../../core/development-tooling/sqliteTypes';
import type {
	TrackerDatabaseIdentity,
	TrackerReplayOperation,
	TrackerSchemaAdapterConfig
} from './TrackerSchemaAdapter.types';
import { trackerCoreSchema } from './tracker-schema-adapter/trackerCoreSchema';
import { initTrackerAreaProjection } from './tracker-schema-adapter/trackerAreaProjection';
import { initTrackerManualIntakeTable } from './tracker-schema-adapter/trackerManualIntakeTable';
import {
	trackerPlanningArtifactFields,
	trackerPlanningPromotionFields
} from '../../utils/projects-sessions/trackerPlanning';
import { chaseProjection } from './tracker-schema-adapter/chaseProjection';
import { trackerMapProgressTable } from './tracker-schema-adapter/trackerMapProgressTable';
import { trackerChatSessionsTable } from './tracker-schema-adapter/trackerChatSessionsTable';
export const trackerItemFields = [
	'kind',
	'title',
	'status',
	'due',
	'start',
	'remind_at',
	'priority',
	'next_step',
	'parked_until',
	'owner',
	'agent',
	'notes',
	'parent',
	'workstream',
	'workstream_evidence',
	'needs_daniel',
	'chief_review',
	'chief_answer',
	'chief_safety_notice',
	'question',
	'answer',
	'answered_at',
	'answered_by',
	'answer_origin',
	'options',
	'confirm',
	'answer_option',
	'attachments',
	'attachment_docs',
	'resolved',
	'callback',
	'deleted',
	'created_at',
	'created_by',
	'blocked_reason',
	'blocked_on',
	'blocked_owner',
	'blocked_recheck_at',
	'blocked_approval',
	'auto',
	'project',
	'repo',
	'checkout',
	'computer',
	'model',
	'explicit_model',
	'context_limit',
	'task_type',
	'sensitive',
	'launch_target',
	'launch_source',
	'launch_pick',
	'schedule_off',
	'schedule_never',
	'schedule_hold_reason',
	'schedule_status',
	'every',
	'every_tz',
	'occurrence',
	'last_result',
	'missed',
	'ignored_reason',
	'ignored_by',
	'ignored_at',
	'ignored_until',
	'ignored_prev_status',
	'adapter_notice',
	'adapter_instructions',
	'adapter_closed',
	'adapter_due_owner',
	'map',
	...trackerPlanningArtifactFields,
	...trackerPlanningPromotionFields
] as const;

const migratedItemIndexes = `
CREATE INDEX IF NOT EXISTS items_remind_at ON items(remind_at)
	WHERE remind_at IS NOT NULL AND deleted = 0 AND status NOT IN ('done', 'ignored');
CREATE INDEX IF NOT EXISTS items_ignored_until ON items(status, deleted, id)
	WHERE deleted = 0 AND title IS NOT NULL AND status = 'ignored' AND ignored_until IS NOT NULL;
CREATE INDEX IF NOT EXISTS items_direct_reminder ON items(deleted, status)
	WHERE title IS NOT NULL AND deleted = 0 AND status <> 'ignored' AND (needs_daniel = 1 OR (status <> 'done' AND due IS NOT NULL));
CREATE INDEX IF NOT EXISTS items_callback ON items(id)
	WHERE title IS NOT NULL AND callback IS NOT NULL;
CREATE INDEX IF NOT EXISTS items_answered_at ON items(answered_at)
	WHERE deleted = 0 AND answered_at IS NOT NULL;
`;

export class TrackerSchemaAdapter {
	private getMetaStatement?: SqliteStatement;
	private setMetaStatement?: SqliteStatement;

	constructor(
		private readonly database: SqliteDatabase,
		private readonly config: TrackerSchemaAdapterConfig = {}
	) {}

	/** Prepare the core Tracker tables without altering existing metadata or sync cursors. */
	initialize(): TrackerDatabaseIdentity {
		this.database.exec('BEGIN IMMEDIATE');
		try {
			this.database.exec(trackerCoreSchema);
			this.migrateColumns();
			this.database.exec(migratedItemIndexes);
			this.database.exec(chaseProjection + trackerMapProgressTable + trackerChatSessionsTable);
			initTrackerAreaProjection(this.database);
			initTrackerManualIntakeTable(this.database);
			const now = this.config.now ?? Date.now;
			const createdAt = Number(this.metadata('created_at', () => String(now())));
			const dbId = this.metadata('db_id', this.config.databaseId ?? randomUUID);
			this.database.exec('COMMIT');
			return { createdAt, dbId };
		} catch (error) {
			this.database.exec('ROLLBACK');
			throw error;
		}
	}

	getMeta(key: string): string | null {
		const row = (this.getMetaStatement ??= this.database.prepare(
			'SELECT v FROM meta WHERE k = ?'
		)).get(key) as { v: string | null } | undefined;
		return row?.v ?? null;
	}

	setMeta(key: string, value: string | number): void {
		(this.setMetaStatement ??= this.database.prepare(
			'INSERT INTO meta(k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v'
		)).run(key, String(value));
	}

	private migrateColumns(): void {
		const ops = this.columns('ops');
		if (!ops.has('actor')) this.database.exec('ALTER TABLE ops ADD COLUMN actor TEXT');
		const items = this.columns('items');
		const added = trackerItemFields.filter((column) => !items.has(column));
		for (const column of added) this.database.exec(`ALTER TABLE items ADD COLUMN ${column} TEXT`);
		if (added.length) this.replayAddedFields(new Set(added));
	}

	private columns(table: 'items' | 'ops'): Set<string> {
		const columns = this.database.prepare(`PRAGMA table_info(${table})`).all() as {
			name: string;
		}[];
		return new Set(columns.map(({ name }) => name));
	}

	private replayAddedFields(added: ReadonlySet<string>): void {
		const operations = this.database
			.prepare('SELECT item_id, fields, hlc FROM ops ORDER BY hlc')
			.all() as TrackerReplayOperation[];
		for (const operation of operations) this.replayOperation(operation, added);
	}

	private replayOperation(operation: TrackerReplayOperation, added: ReadonlySet<string>): void {
		const changes = Object.entries(
			JSON.parse(operation.fields) as Record<string, SqliteValue | boolean>
		);
		const projected = changes.filter(([field]) => added.has(field));
		if (!projected.length) return;
		const row = this.database
			.prepare('SELECT clocks FROM items WHERE id = ?')
			.get(operation.item_id) as { clocks: string } | undefined;
		if (!row) return;
		const clocks = JSON.parse(row.clocks) as Record<string, string>;
		for (const [field, value] of projected) {
			if (clocks[field] && clocks[field] >= operation.hlc) continue;
			clocks[field] = operation.hlc;
			this.database
				.prepare(`UPDATE items SET ${field} = ?, clocks = ? WHERE id = ?`)
				.run(
					typeof value === 'boolean' || typeof value === 'number'
						? String(Number(value))
						: (value ?? null),
					JSON.stringify(clocks),
					operation.item_id
				);
		}
	}

	private metadata(key: string, create: () => string): string {
		const previous = this.getMeta(key);
		if (previous) return previous;
		const value = create();
		this.setMeta(key, value);
		return value;
	}
}
export type {
	TrackerDatabaseIdentity,
	TrackerSchemaAdapterConfig
} from './TrackerSchemaAdapter.types';
