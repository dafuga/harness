// @harness-uid u_kw7hf3onif
function taskReadTypesBlock(): string {
	return `export type TaskStatus = 'open' | 'active' | 'blocked' | 'waiting' | 'done' | 'paused' | 'cancelled';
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
}`;
}

function taskWriteTypesBlock(): string {
	return `export interface TaskControlReceipt {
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
}`;
}

export function tasksDataTypesSource(): string {
	return [taskReadTypesBlock(), taskWriteTypesBlock()].join('\n\n');
}

export function tasksDataHelpersSource(): string {
	return `interface TaskRow {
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
	if (!Number.isSafeInteger(updatedAt) || updatedAt < 0 || !id) fail('invalid-input', 'Invalid task cursor');
	return { updatedAt, id };
}

function requireFreshAssignment(row: TaskRow | null, now: number): string {
	if (!row) fail('NOT_FOUND', 'Task not found');
	if (!row.assigned_agent || row.assigned_at === null || now - row.synced_at > ASSIGNMENT_FRESHNESS_MS)
		fail('STALE_ASSIGNMENT', 'Task has no fresh agent assignment');
	return row.assigned_agent;
}`;
}
