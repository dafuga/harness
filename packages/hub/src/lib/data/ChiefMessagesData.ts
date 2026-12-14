export interface ChiefMessage {
	id: string;
	author: 'chief' | 'owner';
	text: string;
	time: string;
	deliveryState: 'queued' | 'delivered' | 'failed';
}

export interface ReadChiefMessagesQuery {
	after?: string;
}

export interface ReadChiefMessagesResult {
	messages: ChiefMessage[];
	syncedAt: string;
}

interface ChatRow {
	id: string;
	payload: string;
	created_at: number;
	status: string;
}

function normalizeStatus(status: string): ChiefMessage['deliveryState'] {
	if (status === 'delivered' || status === 'applied') return 'delivered';
	if (status === 'refused' || status === 'failed') return 'failed';
	return 'queued';
}

export async function listChiefMessages(
	db: D1Database,
	owner: string,
	query: ReadChiefMessagesQuery = {}
): Promise<ReadChiefMessagesResult> {
	const after = typeof query.after === 'string' ? query.after.trim() : '';
	const sql = after
		? `SELECT id, payload, created_at, status FROM hub_home_chat
		   WHERE actor_id = ? AND created_at > COALESCE((SELECT created_at FROM hub_home_chat WHERE actor_id = ? AND id = ?), 0)
		   ORDER BY created_at ASC, id ASC LIMIT 100`
		: `SELECT id, payload, created_at, status FROM hub_home_chat
		   WHERE actor_id = ? ORDER BY created_at ASC, id ASC LIMIT 100`;
	const stmt = after ? db.prepare(sql).bind(owner, owner, after) : db.prepare(sql).bind(owner);
	const rows = ((await stmt.all<ChatRow>()).results ?? []) as ChatRow[];
	const messages: ChiefMessage[] = rows.map((row) => {
		let text = '';
		try {
			const parsed = JSON.parse(row.payload) as { text?: unknown };
			if (typeof parsed.text === 'string') text = parsed.text;
		} catch {
			text = '';
		}
		return {
			id: row.id,
			author: 'owner',
			text,
			time: new Date(row.created_at).toISOString(),
			deliveryState: normalizeStatus(row.status)
		};
	});
	return { messages, syncedAt: new Date().toISOString() };
}
