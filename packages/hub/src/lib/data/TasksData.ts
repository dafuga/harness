// @harness-generated tasks-api-v1
export type TaskStatus =
	| 'open'
	| 'active'
	| 'blocked'
	| 'waiting'
	| 'done'
	| 'paused'
	| 'cancelled';
export type TaskControlAction = 'pause' | 'resume' | 'cancel' | 'retry';

export interface TaskSummary {
	id: string;
	title: string;
	status: TaskStatus;
	project: string | null;
	assignedAgent: string | null;
	assignedAt: number | null;
	updatedAt: number;
	syncedAt: number;
}

export interface TaskLatestNote {
	text: string;
	updatedAt: number | null;
}

export interface TaskListQuery {
	cursor?: string;
	limit?: number;
	status?: string;
}

export interface TaskListResult {
	tasks: TaskSummary[];
	nextCursor: string | null;
}

export interface TaskDetailResult {
	task: TaskSummary;
	latestNote: TaskLatestNote | null;
}

export interface TaskControlReceipt {
	receipt: {
		requestId: string;
		taskId: string;
		action: TaskControlAction;
		status: 'queued' | 'applied' | 'refused' | 'unconfirmed';
		queuedAt: number;
	};
}

export interface TaskChatReceipt {
	receipt: {
		requestId: string;
		taskId: string;
		status: 'queued' | 'sent' | 'refused' | 'unconfirmed';
		queuedAt: number;
	};
}

export interface ProjectedTaskInput {
	id: string;
	title: string;
	status: TaskStatus;
	project?: string | null;
	assignedAgent?: string | null;
	assignedAt?: number | null;
	latestNote?: string | null;
	latestNoteAt?: number | null;
	updatedAt: number;
}

export interface TasksProjectionPayload {
	mode: 'upsert' | 'replace';
	tasks: ProjectedTaskInput[];
}

export interface TasksProjectionResult {
	synced: number;
	removed: number;
	syncedAt: number;
}

interface TaskRow {
	id: string;
	title: string;
	status: TaskStatus;
	project: string | null;
	assigned_agent: string | null;
	assigned_at: number | null;
	latest_note?: string | null;
	latest_note_at?: number | null;
	updated_at: number;
	synced_at: number;
}

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;
const ASSIGNMENT_FRESHNESS_MS = 15 * 60 * 1000;

function fail(code: string, message: string): never {
	throw Object.assign(new Error(message), { code });
}

function toSummary(row: TaskRow): TaskSummary {
	return {
		id: row.id,
		title: row.title,
		status: row.status,
		project: row.project,
		assignedAgent: row.assigned_agent,
		assignedAt: row.assigned_at,
		updatedAt: row.updated_at,
		syncedAt: row.synced_at
	};
}

function parseCursor(cursor: string): { updatedAt: number; id: string } {
	const at = cursor.indexOf(':');
	if (at <= 0 || at === cursor.length - 1) fail('invalid-input', 'Invalid task cursor');
	const updatedAt = Number(cursor.slice(0, at));
	const id = cursor.slice(at + 1);
	if (!Number.isSafeInteger(updatedAt) || updatedAt < 0 || !id)
		fail('invalid-input', 'Invalid task cursor');
	return { updatedAt, id };
}

function requireFreshAssignment(row: TaskRow | null, now: number): string {
	if (!row) fail('NOT_FOUND', 'Task not found');
	if (
		!row.assigned_agent ||
		row.assigned_at === null ||
		now - row.synced_at > ASSIGNMENT_FRESHNESS_MS
	)
		fail('STALE_ASSIGNMENT', 'Task has no fresh agent assignment');
	return row.assigned_agent;
}

export async function listTasks(
	db: D1Database,
	ownerId: string,
	query: TaskListQuery = {}
): Promise<TaskListResult> {
	const limit = query.limit ?? DEFAULT_LIMIT;
	if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT)
		fail('invalid-input', 'Invalid limit');
	const take = limit + 1;
	const cursor = query.cursor ? parseCursor(query.cursor) : null;
	const status = query.status?.trim() || undefined;
	const result =
		status && cursor
			? await db
					.prepare(
						'SELECT id, title, status, project, assigned_agent, assigned_at, updated_at, synced_at FROM hub_tasks WHERE owner_id = ? AND status = ? AND (updated_at, id) < (?, ?) ORDER BY updated_at DESC, id DESC LIMIT ?'
					)
					.bind(ownerId, status, cursor.updatedAt, cursor.id, take)
					.all<TaskRow>()
			: status
				? await db
						.prepare(
							'SELECT id, title, status, project, assigned_agent, assigned_at, updated_at, synced_at FROM hub_tasks WHERE owner_id = ? AND status = ? ORDER BY updated_at DESC, id DESC LIMIT ?'
						)
						.bind(ownerId, status, take)
						.all<TaskRow>()
				: cursor
					? await db
							.prepare(
								'SELECT id, title, status, project, assigned_agent, assigned_at, updated_at, synced_at FROM hub_tasks WHERE owner_id = ? AND (updated_at, id) < (?, ?) ORDER BY updated_at DESC, id DESC LIMIT ?'
							)
							.bind(ownerId, cursor.updatedAt, cursor.id, take)
							.all<TaskRow>()
					: await db
							.prepare(
								'SELECT id, title, status, project, assigned_agent, assigned_at, updated_at, synced_at FROM hub_tasks WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?'
							)
							.bind(ownerId, take)
							.all<TaskRow>();
	const rows = result.results;
	const hasMore = rows.length > limit;
	const page = (hasMore ? rows.slice(0, limit) : rows).map(toSummary);
	const last = page.at(-1);
	return { tasks: page, nextCursor: hasMore && last ? `${last.updatedAt}:${last.id}` : null };
}

export async function readTask(
	db: D1Database,
	ownerId: string,
	taskId: string
): Promise<TaskDetailResult> {
	const row = await db
		.prepare(
			'SELECT id, title, status, project, assigned_agent, assigned_at, latest_note, latest_note_at, updated_at, synced_at FROM hub_tasks WHERE owner_id = ? AND id = ?'
		)
		.bind(ownerId, taskId)
		.first<TaskRow>();
	if (!row) fail('NOT_FOUND', 'Task not found');
	return {
		task: toSummary(row),
		latestNote:
			row.latest_note != null
				? { text: row.latest_note, updatedAt: row.latest_note_at ?? null }
				: null
	};
}

export async function requestTaskControl(
	db: D1Database,
	ownerId: string,
	taskId: string,
	action: TaskControlAction,
	requestId: string,
	now = Date.now()
): Promise<TaskControlReceipt> {
	const row = await db
		.prepare(
			'SELECT id, title, status, project, assigned_agent, assigned_at, latest_note, latest_note_at, updated_at, synced_at FROM hub_tasks WHERE owner_id = ? AND id = ?'
		)
		.bind(ownerId, taskId)
		.first<TaskRow>();
	const agent = requireFreshAssignment(row, now);
	await db
		.prepare(
			'INSERT INTO hub_task_control (owner_id, request_id, task_id, assigned_agent, action, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(owner_id, request_id) DO NOTHING'
		)
		.bind(ownerId, requestId, taskId, agent, action, 'queued', now)
		.run();
	const saved = await db
		.prepare(
			'SELECT request_id, task_id, action, status, created_at FROM hub_task_control WHERE owner_id = ? AND request_id = ?'
		)
		.bind(ownerId, requestId)
		.first<{
			request_id: string;
			task_id: string;
			action: TaskControlAction;
			status: 'queued' | 'applied' | 'refused' | 'unconfirmed';
			created_at: number;
		}>();
	if (!saved || saved.task_id !== taskId || saved.action !== action)
		fail('CONFLICT', 'Request ID already used for another task control');
	return {
		receipt: {
			requestId: saved.request_id,
			taskId: saved.task_id,
			action: saved.action,
			status: saved.status,
			queuedAt: saved.created_at
		}
	};
}

export async function openTaskChat(
	db: D1Database,
	ownerId: string,
	taskId: string,
	message: string,
	requestId: string,
	now = Date.now()
): Promise<TaskChatReceipt> {
	const row = await db
		.prepare(
			'SELECT id, title, status, project, assigned_agent, assigned_at, latest_note, latest_note_at, updated_at, synced_at FROM hub_tasks WHERE owner_id = ? AND id = ?'
		)
		.bind(ownerId, taskId)
		.first<TaskRow>();
	const agent = requireFreshAssignment(row, now);
	const payload = JSON.stringify({ id: requestId, taskId, agent, message });
	await db
		.prepare(
			'INSERT INTO hub_home_chat (actor_id, id, payload, created_at, status) VALUES (?, ?, ?, ?, ?) ON CONFLICT(actor_id, id) DO NOTHING'
		)
		.bind(ownerId, requestId, payload, now, 'queued')
		.run();
	const saved = await db
		.prepare('SELECT id, status, created_at FROM hub_home_chat WHERE actor_id = ? AND id = ?')
		.bind(ownerId, requestId)
		.first<{
			id: string;
			status: 'queued' | 'sent' | 'refused' | 'unconfirmed';
			created_at: number;
		}>();
	if (!saved) fail('CONFLICT', 'Unable to queue task chat');
	return {
		receipt: {
			requestId: saved.id,
			taskId,
			status: saved.status,
			queuedAt: saved.created_at
		}
	};
}

export async function ingestTasksProjection(
	db: D1Database,
	ownerId: string,
	payload: TasksProjectionPayload,
	now = Date.now()
): Promise<TasksProjectionResult> {
	for (const task of payload.tasks) {
		await db
			.prepare(
				'INSERT INTO hub_tasks (owner_id, id, title, status, project, assigned_agent, assigned_at, latest_note, latest_note_at, updated_at, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(owner_id, id) DO UPDATE SET title = excluded.title, status = excluded.status, project = excluded.project, assigned_agent = excluded.assigned_agent, assigned_at = excluded.assigned_at, latest_note = excluded.latest_note, latest_note_at = excluded.latest_note_at, updated_at = excluded.updated_at, synced_at = excluded.synced_at'
			)
			.bind(
				ownerId,
				task.id,
				task.title,
				task.status,
				task.project ?? null,
				task.assignedAgent ?? null,
				task.assignedAt ?? null,
				task.latestNote ?? null,
				task.latestNoteAt ?? null,
				task.updatedAt,
				now
			)
			.run();
	}
	let removed = 0;
	if (payload.mode === 'replace') {
		const pruned = await db
			.prepare('DELETE FROM hub_tasks WHERE owner_id = ? AND synced_at < ?')
			.bind(ownerId, now)
			.run();
		removed = Number(pruned.meta?.changes ?? 0);
	}
	return { synced: payload.tasks.length, removed, syncedAt: now };
}
