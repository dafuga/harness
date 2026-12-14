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

const emptyCounts = (): SyncHubTablesCounts => ({
	hub_tasks: 0,
	hub_needs_you: 0,
	hub_agents: 0,
	hub_reminders: 0,
	hub_plans: 0,
	hub_scheduled: 0,
	hub_quota: 0
});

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
		} catch {
			// Table may not exist yet before migration in partial environments.
		}
	}
	return max;
}

/**
 * Atomically syncs an owner's published snapshot fields into owner-scoped D1 tables.
 * - Absent/null source fields leave their table untouched.
 * - Present empty lists [] clear that owner's rows only.
 * - Older snapshots than stored synced_at never overwrite newer data.
 */
export async function syncHubTables(
	db: D1Database,
	ownerId: string,
	snapshot: Partial<OwnerHomeSnapshot>,
	snapshotSyncedAt: number
): Promise<SyncHubTablesResult> {
	const storedMax = await latestStoredSyncedAt(db, ownerId);
	if (storedMax !== null && snapshotSyncedAt < storedMax) {
		return { syncedAt: storedMax, skipped: true, tables: emptyCounts() };
	}
	const counts = emptyCounts();
	const stmts: D1PreparedStatement[] = [];
	const syncedAt = Math.trunc(snapshotSyncedAt);

	const tasks = mapTaskRows(snapshot, syncedAt);
	if (tasks !== null) {
		stmts.push(db.prepare('DELETE FROM hub_tasks WHERE owner_id = ?').bind(ownerId));
		for (const t of tasks) {
			stmts.push(
				db
					.prepare(
						'INSERT INTO hub_tasks (owner_id, id, title, status, project, assigned_agent, assigned_at, latest_note, latest_note_at, updated_at, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
					)
					.bind(ownerId, t.id, t.title, t.status, t.project, t.assignedAgent, t.assignedAt, t.latestNote, t.latestNoteAt, t.updatedAt, syncedAt)
			);
		}
		counts.hub_tasks = tasks.length;
	}

	const asks = mapNeedsYouRows(snapshot.openAsks, syncedAt);
	if (asks !== null) {
		stmts.push(db.prepare('DELETE FROM hub_needs_you WHERE owner_id = ?').bind(ownerId));
		for (const a of asks) {
			stmts.push(
				db
					.prepare(
						'INSERT INTO hub_needs_you (owner_id, id, item_id, agent_id, title, question, options_json, confirm_kind, created_at, updated_at, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
					)
					.bind(ownerId, a.id, a.itemId, a.agentId, a.title, a.question, a.optionsJson, a.confirmKind, a.createdAt, a.updatedAt, syncedAt)
			);
		}
		counts.hub_needs_you = asks.length;
	}

	const agents = mapAgentRows(snapshot.agents, syncedAt);
	if (agents !== null) {
		stmts.push(db.prepare('DELETE FROM hub_agents WHERE owner_id = ?').bind(ownerId));
		for (const a of agents) {
			stmts.push(
				db
					.prepare(
						'INSERT INTO hub_agents (owner_id, id, name, state, machine, model, current_task, session_count, task_count, latest_message, updated_at, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
					)
					.bind(ownerId, a.id, a.name, a.state, a.machine, a.model, a.currentTask, a.sessionCount, a.taskCount, a.latestMessage, a.updatedAt, syncedAt)
			);
		}
		counts.hub_agents = agents.length;
	}

	const reminders = mapReminderRows(snapshot.reminders, syncedAt);
	if (reminders !== null) {
		stmts.push(db.prepare('DELETE FROM hub_reminders WHERE owner_id = ?').bind(ownerId));
		for (const r of reminders) {
			stmts.push(
				db
					.prepare(
						'INSERT INTO hub_reminders (owner_id, id, item_id, title, scope, armed_at, due_at, receipt_state, updated_at, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
					)
					.bind(ownerId, r.id, r.itemId, r.title, r.scope, r.armedAt, r.dueAt, r.receiptState, r.updatedAt, syncedAt)
			);
		}
		counts.hub_reminders = reminders.length;
	}

	const plans = mapPlanRows(snapshot.plans, syncedAt);
	if (plans !== null) {
		stmts.push(db.prepare('DELETE FROM hub_plans WHERE owner_id = ?').bind(ownerId));
		for (const p of plans) {
			stmts.push(
				db
					.prepare(
						'INSERT INTO hub_plans (owner_id, id, title, project, state, stage, steps_done, steps_total, steps_json, updated_at, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
					)
					.bind(ownerId, p.id, p.title, p.project, p.state, p.stage, p.stepsDone, p.stepsTotal, p.stepsJson, p.updatedAt, syncedAt)
			);
		}
		counts.hub_plans = plans.length;
	}

	const scheduled = mapScheduledRows(snapshot, syncedAt);
	if (scheduled !== null) {
		stmts.push(db.prepare('DELETE FROM hub_scheduled WHERE owner_id = ?').bind(ownerId));
		for (const s of scheduled) {
			stmts.push(
				db
					.prepare(
						'INSERT INTO hub_scheduled (owner_id, id, title, source, due_state, due_at, agent, machine, recurrence, updated_at, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
					)
					.bind(ownerId, s.id, s.title, s.source, s.dueState, s.dueAt, s.agent, s.machine, s.recurrence, s.updatedAt, syncedAt)
			);
		}
		counts.hub_scheduled = scheduled.length;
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
	return { syncedAt, skipped: false, tables: counts };
}
