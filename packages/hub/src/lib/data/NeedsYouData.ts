// @harness-generated operation-api-v1
export interface OpenAskSummary {
	id: string;
	itemId: string;
	agentId: string;
	title: string;
	question: string;
	options: { label: string; effect: string; recommended: boolean }[];
	confirmKind: string | null;
	createdAt: number;
	updatedAt: number;
	syncedAt: number;
}

export interface ReadOpenAsksQuery {
	cursor?: string;
	limit?: number;
}

export interface ReadOpenAsksResult {
	asks: OpenAskSummary[];
	nextCursor: string | null;
}

interface Row {
	id: string;
	item_id: string;
	agent_id: string;
	title: string;
	question: string;
	options_json: string;
	confirm_kind: string | null;
	created_at: number;
	updated_at: number;
	synced_at: number;
}

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;

function fail(code: string, message: string): never {
	throw Object.assign(new Error(message), { code });
}

function parseJsonArray<T>(raw: string): T {
	const parsed: unknown = JSON.parse(raw);
	return (Array.isArray(parsed) ? parsed : []) as T;
}

function parseCursor(cursor: string): { sort: number; id: string } {
	const at = cursor.indexOf(':');
	if (at <= 0 || at === cursor.length - 1) fail('invalid-input', 'Invalid cursor');
	const sort = Number(cursor.slice(0, at));
	const id = cursor.slice(at + 1);
	if (!Number.isSafeInteger(sort) || sort < 0 || !id) fail('invalid-input', 'Invalid cursor');
	return { sort, id };
}

function toSummary(row: Row): OpenAskSummary {
	return {
		id: row.id,
		itemId: row.item_id,
		agentId: row.agent_id,
		title: row.title,
		question: row.question,
		options: parseJsonArray<{ label: string; effect: string; recommended: boolean }[]>(
			row.options_json
		),
		confirmKind: row.confirm_kind,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		syncedAt: row.synced_at
	};
}

export async function listOpenAsks(
	db: D1Database,
	ownerId: string,
	query: ReadOpenAsksQuery = {}
): Promise<ReadOpenAsksResult> {
	const limit = query.limit ?? DEFAULT_LIMIT;
	if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT)
		fail('invalid-input', 'Invalid limit');
	const take = limit + 1;
	const cursor = query.cursor ? parseCursor(query.cursor) : null;
	const result = cursor
		? await db
				.prepare(
					'SELECT id, item_id, agent_id, title, question, options_json, confirm_kind, created_at, updated_at, synced_at FROM hub_needs_you WHERE owner_id = ? AND (created_at, id) > (?, ?) ORDER BY created_at ASC, id ASC LIMIT ?'
				)
				.bind(ownerId, cursor.sort, cursor.id, take)
				.all<Row>()
		: await db
				.prepare(
					'SELECT id, item_id, agent_id, title, question, options_json, confirm_kind, created_at, updated_at, synced_at FROM hub_needs_you WHERE owner_id = ? ORDER BY created_at ASC, id ASC LIMIT ?'
				)
				.bind(ownerId, take)
				.all<Row>();
	const rows = result.results;
	const hasMore = rows.length > limit;
	const page = (hasMore ? rows.slice(0, limit) : rows).map(toSummary);
	const last = page.at(-1);
	return { asks: page, nextCursor: hasMore && last ? `${last.createdAt}:${last.id}` : null };
}
