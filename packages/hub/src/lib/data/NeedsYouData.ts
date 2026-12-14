// @harness-generated operation-api-v1
export type OpenAskConfirmKind = 'deploy' | 'money' | 'secret' | null;

export interface OpenAskOption {
	label: string;
	effect: string;
	recommended?: true;
}

export interface OpenAskSummary {
	id: string;
	itemId: string;
	agentId: string;
	title: string;
	question: string;
	options: OpenAskOption[];
	confirm?: OpenAskConfirmKind;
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
	/** Open questions on this page whose choices cannot be shown, so none disappears silently. */
	unreadable: number;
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

function confirmation(value: string | null): Pick<OpenAskSummary, 'confirm'> {
	if (value === null) return {};
	if (value === 'money' || value === 'secret' || value === 'deploy') return { confirm: value };
	fail('invalid-decision', 'Unknown confirmation requirement');
}

function decisionOptions(raw: string): OpenAskSummary['options'] {
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		fail('invalid-decision', 'Invalid option data');
	}
	if (!Array.isArray(parsed) || parsed.length < 2 || parsed.length > 4)
		fail('invalid-decision', 'Expected two to four choices');
	const options = parsed.map((option) => {
		if (
			!option ||
			typeof option.label !== 'string' ||
			!option.label.trim() ||
			option.label.length > 2000 ||
			typeof option.effect !== 'string' ||
			(option.recommended !== undefined && typeof option.recommended !== 'boolean')
		)
			fail('invalid-decision', 'Invalid choice');
		return {
			label: option.label,
			effect: option.effect,
			...(option.recommended && { recommended: true as const })
		};
	});
	if (options.filter((option) => option.recommended).length > 1)
		fail('invalid-decision', 'Multiple recommendations');
	return options;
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
		options: decisionOptions(row.options_json),
		...confirmation(row.confirm_kind),
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		syncedAt: row.synced_at
	};
}

/** One question with unusable choices is counted, not listed, so the others can still be answered. */
function readableAsk(row: Row): OpenAskSummary[] {
	try {
		return [toSummary(row)];
	} catch {
		return [];
	}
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
	const shown = rows.slice(0, limit);
	const last = shown.at(-1);
	const asks = shown.flatMap(readableAsk);
	return {
		asks,
		unreadable: shown.length - asks.length,
		nextCursor: hasMore && last ? `${last.created_at}:${last.id}` : null
	};
}
