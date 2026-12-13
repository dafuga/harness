// @harness-uid u_kw7hf3onif
import { tasksDataHelpersSource, tasksDataTypesSource } from './tasksProjectionDataTypes';
import { TASKS_SQL } from './tasksProjectionSchema';

function tasksReadOpsBlock(): string {
	return `export async function listTasks(
	db: D1Database,
	ownerId: string,
	query: TaskListQuery = {}
): Promise<TaskListResult> {
	const limit = query.limit ?? DEFAULT_LIMIT;
	if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) fail('invalid-input', 'Invalid limit');
	const take = limit + 1;
	const cursor = query.cursor ? parseCursor(query.cursor) : null;
	const status = query.status?.trim() || undefined;
	const result = status && cursor
		? await db.prepare(${JSON.stringify(TASKS_SQL.listStatusCursor)}).bind(ownerId, status, cursor.updatedAt, cursor.id, take).all<TaskRow>()
		: status
			? await db.prepare(${JSON.stringify(TASKS_SQL.listStatus)}).bind(ownerId, status, take).all<TaskRow>()
			: cursor
				? await db.prepare(${JSON.stringify(TASKS_SQL.listCursor)}).bind(ownerId, cursor.updatedAt, cursor.id, take).all<TaskRow>()
				: await db.prepare(${JSON.stringify(TASKS_SQL.listBase)}).bind(ownerId, take).all<TaskRow>();
	const rows = result.results;
	const hasMore = rows.length > limit;
	const page = (hasMore ? rows.slice(0, limit) : rows).map(toSummary);
	const last = page.at(-1);
	return { tasks: page, nextCursor: hasMore && last ? \`\${last.updatedAt}:\${last.id}\` : null };
}

export async function readTask(
	db: D1Database,
	ownerId: string,
	taskId: string
): Promise<TaskDetailResult> {
	const row = await db.prepare(${JSON.stringify(TASKS_SQL.readTask)}).bind(ownerId, taskId).first<TaskRow>();
	if (!row) fail('NOT_FOUND', 'Task not found');
	return {
		task: toSummary(row),
		latestNote: row.latest_note != null ? { text: row.latest_note, updatedAt: row.latest_note_at ?? null } : null
	};
}`;
}

function taskControlOpBlock(): string {
	return `export async function requestTaskControl(
	db: D1Database,
	ownerId: string,
	taskId: string,
	action: TaskControlAction,
	requestId: string,
	now = Date.now()
): Promise<TaskControlReceipt> {
	const row = await db.prepare(${JSON.stringify(TASKS_SQL.readTask)}).bind(ownerId, taskId).first<TaskRow>();
	const agent = requireFreshAssignment(row, now);
	await db.prepare(${JSON.stringify(TASKS_SQL.insertControl)}).bind(ownerId, requestId, taskId, agent, action, 'queued', now).run();
	const saved = await db.prepare(${JSON.stringify(TASKS_SQL.readControl)}).bind(ownerId, requestId).first<{
		request_id: string;
		task_id: string;
		action: TaskControlAction;
		status: 'queued' | 'applied' | 'refused' | 'unconfirmed';
		created_at: number;
	}>();
	if (!saved || saved.task_id !== taskId || saved.action !== action) fail('CONFLICT', 'Request ID already used for another task control');
	return {
		receipt: {
			requestId: saved.request_id,
			taskId: saved.task_id,
			action: saved.action,
			status: saved.status,
			queuedAt: saved.created_at
		}
	};
}`;
}

function taskChatOpBlock(): string {
	return `export async function openTaskChat(
	db: D1Database,
	ownerId: string,
	taskId: string,
	message: string,
	requestId: string,
	now = Date.now()
): Promise<TaskChatReceipt> {
	const row = await db.prepare(${JSON.stringify(TASKS_SQL.readTask)}).bind(ownerId, taskId).first<TaskRow>();
	const agent = requireFreshAssignment(row, now);
	const payload = JSON.stringify({ id: requestId, taskId, agent, message });
	await db.prepare(${JSON.stringify(TASKS_SQL.insertChat)}).bind(ownerId, requestId, payload, now, 'queued').run();
	const saved = await db.prepare(${JSON.stringify(TASKS_SQL.readChat)}).bind(ownerId, requestId).first<{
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
}`;
}

function tasksProjectionOpBlock(): string {
	return `export async function ingestTasksProjection(
	db: D1Database,
	ownerId: string,
	payload: TasksProjectionPayload,
	now = Date.now()
): Promise<TasksProjectionResult> {
	for (const task of payload.tasks) {
		await db.prepare(${JSON.stringify(TASKS_SQL.upsertTask)}).bind(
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
		).run();
	}
	let removed = 0;
	if (payload.mode === 'replace') {
		const pruned = await db.prepare(${JSON.stringify(TASKS_SQL.pruneTasks)}).bind(ownerId, now).run();
		removed = Number(pruned.meta?.changes ?? 0);
	}
	return { synced: payload.tasks.length, removed, syncedAt: now };
}`;
}

export function tasksDataSource(): string {
	return [
		tasksDataTypesSource(),
		tasksDataHelpersSource(),
		tasksReadOpsBlock(),
		taskControlOpBlock(),
		taskChatOpBlock(),
		tasksProjectionOpBlock()
	].join('\n\n');
}
