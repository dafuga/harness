import type { OwnerHomeSnapshot } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import {
	mapAgentRows,
	mapNeedsYouRows,
	mapPlanRows,
	mapQuotaRow,
	mapReminderRows,
	mapScheduledRows,
	mapTaskRows
} from './syncHubTablesMappers';

export interface SyncHubTablesCounts {
	hub_tasks: number;
	hub_needs_you: number;
	hub_agents: number;
	hub_reminders: number;
	hub_plans: number;
	hub_scheduled: number;
	hub_quota: number;
}

export interface SyncHubTablesResult {
	syncedAt: number;
	skipped: boolean;
	skippedRows: number;
	tables: SyncHubTablesCounts;
}

const SYNCED_TABLES = [
	'hub_tasks',
	'hub_needs_you',
	'hub_agents',
	'hub_reminders',
	'hub_plans',
	'hub_scheduled',
	'hub_quota'
] as const;

/** Keep each bound JSON parameter well under D1's 1 MB value limit. */
const MAX_JSON_CHUNK_BYTES = 500_000;

const emptyCounts = (): SyncHubTablesCounts => ({
	hub_tasks: 0,
	hub_needs_you: 0,
	hub_agents: 0,
	hub_reminders: 0,
	hub_plans: 0,
	hub_scheduled: 0,
	hub_quota: 0
});

function chunkJsonRows<T>(rows: T[]): string[] {
	if (!rows.length) return [];
	const full = JSON.stringify(rows);
	if (full.length <= MAX_JSON_CHUNK_BYTES) return [full];
	const chunks: string[] = [];
	let batch: T[] = [];
	let size = 2;
	for (const row of rows) {
		const itemLen = JSON.stringify(row).length + 1;
		if (batch.length && size + itemLen > MAX_JSON_CHUNK_BYTES) {
			chunks.push(JSON.stringify(batch));
			batch = [];
			size = 2;
		}
		batch.push(row);
		size += itemLen;
	}
	if (batch.length) chunks.push(JSON.stringify(batch));
	return chunks;
}

async function latestStoredSyncedAt(db: D1Database, ownerId: string): Promise<number | null> {
	let max: number | null = null;
	for (const table of SYNCED_TABLES) {
		try {
			const row = await db
				.prepare(`SELECT MAX(synced_at) AS max_synced FROM ${table} WHERE owner_id = ?`)
				.bind(ownerId)
				.first<{ max_synced: number | null }>();
			if (typeof row?.max_synced === 'number' && (max === null || row.max_synced > max)) {
				max = row.max_synced;
			}
		} catch (cause) {
			const msg = cause instanceof Error ? cause.message : String(cause);
			if (/no such table/i.test(msg)) continue;
			throw cause;
		}
	}
	return max;
}

function pushJsonInsert<T>(
	db: D1Database,
	stmts: D1PreparedStatement[],
	table: string,
	ownerId: string,
	syncedAt: number,
	rows: T[],
	insertSql: string,
	keep = ''
): void {
	stmts.push(db.prepare(`DELETE FROM ${table} WHERE owner_id = ?${keep}`).bind(ownerId));
	for (const chunk of chunkJsonRows(rows)) {
		stmts.push(db.prepare(insertSql).bind(ownerId, syncedAt, chunk));
	}
}

const INSERT_TASKS_SQL =
	"INSERT INTO hub_tasks (owner_id, id, title, status, project, assigned_agent, assigned_at, latest_note, latest_note_at, updated_at, synced_at) SELECT ?1, json_extract(value, '$.id'), json_extract(value, '$.title'), json_extract(value, '$.status'), json_extract(value, '$.project'), json_extract(value, '$.assignedAgent'), json_extract(value, '$.assignedAt'), json_extract(value, '$.latestNote'), json_extract(value, '$.latestNoteAt'), json_extract(value, '$.updatedAt'), ?2 FROM json_each(?3)";
const INSERT_ASKS_SQL =
	"INSERT INTO hub_needs_you (owner_id, id, item_id, agent_id, title, question, options_json, confirm_kind, created_at, updated_at, synced_at) SELECT ?1, json_extract(value, '$.id'), json_extract(value, '$.itemId'), json_extract(value, '$.agentId'), json_extract(value, '$.title'), json_extract(value, '$.question'), json_extract(value, '$.optionsJson'), json_extract(value, '$.confirmKind'), json_extract(value, '$.createdAt'), json_extract(value, '$.updatedAt'), ?2 FROM json_each(?3)";
const INSERT_AGENTS_SQL =
	"INSERT INTO hub_agents (owner_id, id, name, state, machine, model, current_task, session_count, task_count, latest_message, updated_at, synced_at) SELECT ?1, json_extract(value, '$.id'), json_extract(value, '$.name'), json_extract(value, '$.state'), json_extract(value, '$.machine'), json_extract(value, '$.model'), json_extract(value, '$.currentTask'), json_extract(value, '$.sessionCount'), json_extract(value, '$.taskCount'), json_extract(value, '$.latestMessage'), json_extract(value, '$.updatedAt'), ?2 FROM json_each(?3)";
const INSERT_REMINDERS_SQL =
	"INSERT INTO hub_reminders (owner_id, id, item_id, title, scope, armed_at, due_at, receipt_state, updated_at, synced_at) SELECT ?1, json_extract(value, '$.id'), json_extract(value, '$.itemId'), json_extract(value, '$.title'), json_extract(value, '$.scope'), json_extract(value, '$.armedAt'), json_extract(value, '$.dueAt'), json_extract(value, '$.receiptState'), json_extract(value, '$.updatedAt'), ?2 FROM json_each(?3)";
const INSERT_PLANS_SQL =
	"INSERT INTO hub_plans (owner_id, id, title, project, state, stage, steps_done, steps_total, steps_json, updated_at, synced_at) SELECT ?1, json_extract(value, '$.id'), json_extract(value, '$.title'), json_extract(value, '$.project'), json_extract(value, '$.state'), json_extract(value, '$.stage'), json_extract(value, '$.stepsDone'), json_extract(value, '$.stepsTotal'), json_extract(value, '$.stepsJson'), json_extract(value, '$.updatedAt'), ?2 FROM json_each(?3)";
const INSERT_SCHEDULED_SQL =
	"INSERT INTO hub_scheduled (owner_id, id, title, source, due_state, due_at, agent, machine, recurrence, updated_at, synced_at) SELECT ?1, json_extract(value, '$.id'), json_extract(value, '$.title'), json_extract(value, '$.source'), json_extract(value, '$.dueState'), json_extract(value, '$.dueAt'), json_extract(value, '$.agent'), json_extract(value, '$.machine'), json_extract(value, '$.recurrence'), json_extract(value, '$.updatedAt'), ?2 FROM json_each(?3)";

export async function syncHubTables(
	db: D1Database,
	ownerId: string,
	snapshot: Partial<OwnerHomeSnapshot>,
	snapshotSyncedAt: number
): Promise<SyncHubTablesResult> {
	const storedMax = await latestStoredSyncedAt(db, ownerId);
	if (storedMax !== null && snapshotSyncedAt < storedMax) {
		return { syncedAt: storedMax, skipped: true, skippedRows: 0, tables: emptyCounts() };
	}
	const counts = emptyCounts();
	const stmts: D1PreparedStatement[] = [];
	const syncedAt = Math.trunc(snapshotSyncedAt);
	let skippedRows = 0;

	const tasks = mapTaskRows(snapshot);
	if (tasks !== null) {
		skippedRows += tasks.skipped;
		pushJsonInsert(db, stmts, 'hub_tasks', ownerId, syncedAt, tasks.rows, INSERT_TASKS_SQL);
		counts.hub_tasks = tasks.rows.length;
	}
	const asks = mapNeedsYouRows(snapshot.openAsks);
	if (asks !== null) {
		skippedRows += asks.skipped;
		pushJsonInsert(db, stmts, 'hub_needs_you', ownerId, syncedAt, asks.rows, INSERT_ASKS_SQL);
		counts.hub_needs_you = asks.rows.length;
	}
	const agents = mapAgentRows(snapshot.agents);
	if (agents !== null) {
		skippedRows += agents.skipped;
		pushJsonInsert(db, stmts, 'hub_agents', ownerId, syncedAt, agents.rows, INSERT_AGENTS_SQL);
		counts.hub_agents = agents.rows.length;
	}
	const reminders = mapReminderRows(snapshot.reminders);
	if (reminders !== null) {
		skippedRows += reminders.skipped;
		pushJsonInsert(db, stmts, 'hub_reminders', ownerId, syncedAt, reminders.rows, INSERT_REMINDERS_SQL);
		counts.hub_reminders = reminders.rows.length;
	}
	const plans = mapPlanRows(snapshot.plans);
	if (plans !== null) {
		skippedRows += plans.skipped;
		pushJsonInsert(db, stmts, 'hub_plans', ownerId, syncedAt, plans.rows, INSERT_PLANS_SQL);
		counts.hub_plans = plans.rows.length;
	}
	const scheduled = mapScheduledRows(snapshot, syncedAt);
	if (scheduled !== null) {
		skippedRows += scheduled.skipped;
		const keep = scheduled.trackerOnly ? " AND source = 'tracker'" : '';
		pushJsonInsert(db, stmts, 'hub_scheduled', ownerId, syncedAt, scheduled.rows, INSERT_SCHEDULED_SQL, keep);
		counts.hub_scheduled = scheduled.rows.length;
	}
	const quota = mapQuotaRow(snapshot);
	if (quota !== null) {
		stmts.push(
			db
				.prepare(
					'INSERT INTO hub_quota (owner_id, quota_json, quota_usage_json, updated_at, synced_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(owner_id) DO UPDATE SET quota_json = COALESCE(excluded.quota_json, hub_quota.quota_json), quota_usage_json = COALESCE(excluded.quota_usage_json, hub_quota.quota_usage_json), updated_at = excluded.updated_at, synced_at = excluded.synced_at'
				)
				.bind(ownerId, quota.quotaJson, quota.quotaUsageJson, syncedAt, syncedAt)
		);
		counts.hub_quota = 1;
	}
	if (stmts.length > 0) await db.batch(stmts);
	return { syncedAt, skipped: false, skippedRows, tables: counts };
}
