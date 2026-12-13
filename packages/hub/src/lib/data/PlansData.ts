// @harness-generated operation-api-v1
export interface PlanSummary {
	id: string;
	title: string;
	project: string | null;
	state: string;
	stage: string | null;
	stepsDone: number;
	stepsTotal: number;
	steps: { title: string; done: boolean }[];
	updatedAt: number;
	syncedAt: number;
}

export interface ReadPlansQuery {
	cursor?: string;
	limit?: number;
}

export interface ReadPlansResult {
	plans: PlanSummary[];
	nextCursor: string | null;
}

interface Row {
	id: string;
	title: string;
	project: string | null;
	state: string;
	stage: string | null;
	steps_done: number;
	steps_total: number;
	steps_json: string;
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

function toSummary(row: Row): PlanSummary {
	return {
		id: row.id,
		title: row.title,
		project: row.project,
		state: row.state,
		stage: row.stage,
		stepsDone: row.steps_done,
		stepsTotal: row.steps_total,
		steps: parseJsonArray<{ title: string; done: boolean }[]>(row.steps_json),
		updatedAt: row.updated_at,
		syncedAt: row.synced_at
	};
}

export async function listPlans(
	db: D1Database,
	ownerId: string,
	query: ReadPlansQuery = {}
): Promise<ReadPlansResult> {
	const limit = query.limit ?? DEFAULT_LIMIT;
	if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT)
		fail('invalid-input', 'Invalid limit');
	const take = limit + 1;
	const cursor = query.cursor ? parseCursor(query.cursor) : null;
	const result = cursor
		? await db
				.prepare(
					'SELECT id, title, project, state, stage, steps_done, steps_total, steps_json, updated_at, synced_at FROM hub_plans WHERE owner_id = ? AND (updated_at, id) < (?, ?) ORDER BY updated_at DESC, id DESC LIMIT ?'
				)
				.bind(ownerId, cursor.sort, cursor.id, take)
				.all<Row>()
		: await db
				.prepare(
					'SELECT id, title, project, state, stage, steps_done, steps_total, steps_json, updated_at, synced_at FROM hub_plans WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?'
				)
				.bind(ownerId, take)
				.all<Row>();
	const rows = result.results;
	const hasMore = rows.length > limit;
	const page = (hasMore ? rows.slice(0, limit) : rows).map(toSummary);
	const last = page.at(-1);
	return { plans: page, nextCursor: hasMore && last ? `${last.updatedAt}:${last.id}` : null };
}
