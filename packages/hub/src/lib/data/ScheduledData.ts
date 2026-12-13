// @harness-generated operation-api-v1
export interface ScheduledRunSummary {
	id: string;
	title: string;
	source: string;
	dueState: string;
	dueAt: number;
	agent: string | null;
	machine: string | null;
	recurrence: string | null;
	updatedAt: number;
	syncedAt: number;
}

export interface ReadScheduledQuery {
	cursor?: string;
	limit?: number;
	source?: 'all' | 'tracker' | 'claude';
}

export interface ReadScheduledResult {
	runs: ScheduledRunSummary[];
	nextCursor: string | null;
}

interface Row {
	id: string;
	title: string;
	source: string;
	due_state: string;
	due_at: number;
	agent: string | null;
	machine: string | null;
	recurrence: string | null;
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

function toSummary(row: Row): ScheduledRunSummary {
	return {
		id: row.id,
		title: row.title,
		source: row.source,
		dueState: row.due_state,
		dueAt: row.due_at,
		agent: row.agent,
		machine: row.machine,
		recurrence: row.recurrence,
		updatedAt: row.updated_at,
		syncedAt: row.synced_at
	};
}

export async function listScheduled(
	db: D1Database,
	ownerId: string,
	query: ReadScheduledQuery = {}
): Promise<ReadScheduledResult> {
	const limit = query.limit ?? DEFAULT_LIMIT;
	if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT)
		fail('invalid-input', 'Invalid limit');
	const filter = query.source ?? 'all';
	if (!['all', 'tracker', 'claude'].includes(filter)) fail('invalid-input', 'Invalid source');
	const source = filter === 'all' ? '%' : filter;
	const take = limit + 1;
	const cursor = query.cursor ? parseCursor(query.cursor) : null;
	const result = cursor
		? await db
				.prepare(
					'SELECT id, title, source, due_state, due_at, agent, machine, recurrence, updated_at, synced_at FROM hub_scheduled WHERE owner_id = ? AND source LIKE ? AND (due_at, id) > (?, ?) ORDER BY due_at ASC, id ASC LIMIT ?'
				)
				.bind(ownerId, source, cursor.sort, cursor.id, take)
				.all<Row>()
		: await db
				.prepare(
					'SELECT id, title, source, due_state, due_at, agent, machine, recurrence, updated_at, synced_at FROM hub_scheduled WHERE owner_id = ? AND source LIKE ? ORDER BY due_at ASC, id ASC LIMIT ?'
				)
				.bind(ownerId, source, take)
				.all<Row>();
	const rows = result.results;
	const hasMore = rows.length > limit;
	const page = rows.slice(0, limit).map(toSummary);
	const last = page.at(-1);
	return { runs: page, nextCursor: hasMore && last ? `${last.dueAt}:${last.id}` : null };
}
