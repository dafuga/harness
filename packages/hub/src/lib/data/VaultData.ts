// @harness-generated operation-api-v1
export interface VaultRequestSummary {
	id: string;
	agent: string;
	taskLabel: string;
	status: string;
	safeOutcome: string | null;
	requestedAt: number;
	updatedAt: number;
	syncedAt: number;
}

export interface ReadRequestsQuery {
	cursor?: string;
	limit?: number;
}

export interface ReadRequestsResult {
	requests: VaultRequestSummary[];
	nextCursor: string | null;
}

interface Row {
	id: string;
	agent: string;
	task_label: string;
	status: string;
	safe_outcome: string | null;
	requested_at: number;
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

function toSummary(row: Row): VaultRequestSummary {
	return {
		id: row.id,
		agent: row.agent,
		taskLabel: row.task_label,
		status: row.status,
		safeOutcome: row.safe_outcome,
		requestedAt: row.requested_at,
		updatedAt: row.updated_at,
		syncedAt: row.synced_at
	};
}

export async function listRequests(
	db: D1Database,
	ownerId: string,
	query: ReadRequestsQuery = {}
): Promise<ReadRequestsResult> {
	const limit = query.limit ?? DEFAULT_LIMIT;
	if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT)
		fail('invalid-input', 'Invalid limit');
	const take = limit + 1;
	const cursor = query.cursor ? parseCursor(query.cursor) : null;
	const result = cursor
		? await db
				.prepare(
					'SELECT id, agent, task_label, status, safe_outcome, requested_at, updated_at, synced_at FROM hub_vault_requests WHERE owner_id = ? AND (updated_at, id) < (?, ?) ORDER BY updated_at DESC, id DESC LIMIT ?'
				)
				.bind(ownerId, cursor.sort, cursor.id, take)
				.all<Row>()
		: await db
				.prepare(
					'SELECT id, agent, task_label, status, safe_outcome, requested_at, updated_at, synced_at FROM hub_vault_requests WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?'
				)
				.bind(ownerId, take)
				.all<Row>();
	const rows = result.results;
	const hasMore = rows.length > limit;
	const page = (hasMore ? rows.slice(0, limit) : rows).map(toSummary);
	const last = page.at(-1);
	return { requests: page, nextCursor: hasMore && last ? `${last.updatedAt}:${last.id}` : null };
}
