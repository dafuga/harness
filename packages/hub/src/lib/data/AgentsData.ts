// @harness-generated operation-api-v1
export interface AgentSummary {
	id: string;
	name: string;
	state: string;
	machine: string | null;
	model: string | null;
	currentTask: string | null;
	sessionCount: number;
	taskCount: number;
	latestMessage: string | null;
	updatedAt: number;
	syncedAt: number;
}

export interface ReadAgentsQuery {
	cursor?: string;
	limit?: number;
}

export interface ReadAgentsResult {
	agents: AgentSummary[];
	nextCursor: string | null;
}

interface Row {
	id: string;
	name: string;
	state: string;
	machine: string | null;
	model: string | null;
	current_task: string | null;
	session_count: number;
	task_count: number;
	latest_message: string | null;
	updated_at: number;
	synced_at: number;
}

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;

function fail(code: string, message: string): never {
	throw Object.assign(new Error(message), { code });
}

function parseCursor(cursor: string): { sort: number; id: string } {
	const at = cursor.indexOf(':');
	if (at <= 0 || at === cursor.length - 1) fail('invalid-input', 'Invalid cursor');
	const sort = Number(cursor.slice(0, at));
	const id = cursor.slice(at + 1);
	if (!Number.isSafeInteger(sort) || sort < 0 || !id) fail('invalid-input', 'Invalid cursor');
	return { sort, id };
}

function toSummary(row: Row): AgentSummary {
	return {
		id: row.id,
		name: row.name,
		state: row.state,
		machine: row.machine,
		model: row.model,
		currentTask: row.current_task,
		sessionCount: row.session_count,
		taskCount: row.task_count,
		latestMessage: row.latest_message,
		updatedAt: row.updated_at,
		syncedAt: row.synced_at
	};
}

export async function listAgents(
	db: D1Database,
	ownerId: string,
	query: ReadAgentsQuery = {}
): Promise<ReadAgentsResult> {
	const limit = query.limit ?? DEFAULT_LIMIT;
	if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT)
		fail('invalid-input', 'Invalid limit');
	const take = limit + 1;
	const cursor = query.cursor ? parseCursor(query.cursor) : null;
	const result = cursor
		? await db
				.prepare(
					'SELECT id, name, state, machine, model, current_task, session_count, task_count, latest_message, updated_at, synced_at FROM hub_agents WHERE owner_id = ? AND (updated_at, id) < (?, ?) ORDER BY updated_at DESC, id DESC LIMIT ?'
				)
				.bind(ownerId, cursor.sort, cursor.id, take)
				.all<Row>()
		: await db
				.prepare(
					'SELECT id, name, state, machine, model, current_task, session_count, task_count, latest_message, updated_at, synced_at FROM hub_agents WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?'
				)
				.bind(ownerId, take)
				.all<Row>();
	const rows = result.results;
	const hasMore = rows.length > limit;
	const page = (hasMore ? rows.slice(0, limit) : rows).map(toSummary);
	const last = page.at(-1);
	return { agents: page, nextCursor: hasMore && last ? `${last.updatedAt}:${last.id}` : null };
}
