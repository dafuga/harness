import { scanApprovalWaits } from './approvalWaits';
import type { ChiefAlertKind, EnqueueEntry, ScanContext, StoredOpRow } from './chiefAlerts.types';
import { readChiefMeta, writeChiefMeta } from './chiefAlertsSchema';
import { nextScheduledDigest } from './chiefDigest';
import { pruneChiefInbox } from './chiefInboxPrune';

const waitingOnCosPattern = /\bwaiting on (?:the )?chief of staff\b|\bwaiting on cos\b/i;
const cloudMessage = /^Hub message ([a-z0-9]{10}-[a-f0-9]{8}) to Chief of Staff: (.+)$/;
const cosNotePattern = /^\[hub-message:cos:([^\]]+)\]\s*(.+)$/s;

/** Prune old acknowledged rows, then enqueue deduplicated CoS alerts and due digests. */
export function scanChiefWork(ctx: ScanContext): number {
	pruneChiefInbox(ctx.sql, ctx.now);
	let enqueued = scanOpsForAlerts(ctx);
	for (const entry of scanApprovalWaits(ctx)) {
		if (persistChiefEntry(ctx, entry)) enqueued++;
	}
	const digest = nextScheduledDigest(ctx);
	if (digest && persistChiefEntry(ctx, digest)) enqueued++;
	return enqueued;
}

function scanOpsForAlerts(ctx: ScanContext): number {
	const lastSeq = Number(readChiefMeta(ctx.sql, 'last_op_seq') ?? '0');
	const rows = ctx.sql
		.exec<StoredOpRow>(
			'SELECT seq, op_id, item_id, fields, hlc, node FROM ops WHERE seq > ? ORDER BY seq LIMIT 500',
			lastSeq
		)
		.toArray();
	if (rows.length === 0) return 0;
	let enqueued = 0;
	for (const row of rows) {
		const entry = alertFromOp(ctx.sql, row, ctx.node, ctx.now);
		if (entry && persistChiefEntry(ctx, entry)) enqueued++;
	}
	writeChiefMeta(ctx.sql, 'last_op_seq', String(rows[rows.length - 1].seq));
	return enqueued;
}

function alertFromOp(
	sql: SqlStorage,
	row: StoredOpRow,
	hubNode: string,
	now: number
): EnqueueEntry | undefined {
	const fields = safeJson(row.fields);
	const item = readItemState(sql, row.item_id);
	if (Boolean(item.deleted) || item.status === 'ignored') return undefined;
	const text = fields['note+'];
	const note = typeof text === 'string' ? chiefNote(row, text) : null;
	if (note) {
		return {
			id: `alert|hub_message|${row.item_id}|${note[1]}`,
			kind: 'hub_message',
			itemId: row.item_id,
			payload: buildPayload('hub_message', row.item_id, item, {
				message_id: note[1],
				text: note[2].trim(),
				node: hubNode,
				occurred_at: new Date(now).toISOString()
			})
		};
	}
	const kind = detectAlertKind(fields, item);
	if (!kind) return undefined;
	return {
		id: `alert|${kind}|${row.item_id}|${row.op_id}`,
		kind,
		itemId: row.item_id,
		payload: buildPayload(kind, row.item_id, item, {
			op_id: row.op_id,
			node: hubNode,
			occurred_at: new Date(now).toISOString()
		})
	};
}

function detectAlertKind(
	fields: Record<string, unknown>,
	item: Record<string, unknown>
): ChiefAlertKind | undefined {
	if (isNeedsDanielAlert(fields, item)) return 'needs_daniel';
	if (isBlockedAlert(fields, item)) return 'blocked';
	if (fields.status === 'done' && item.status === 'done' && Boolean(item.agent)) return 'done';
	return undefined;
}

function isNeedsDanielAlert(
	fields: Record<string, unknown>,
	item: Record<string, unknown>
): boolean {
	return Boolean(fields.needs_daniel && item.needs_daniel && !item.resolved && !item.chief_review);
}

function isBlockedAlert(fields: Record<string, unknown>, item: Record<string, unknown>): boolean {
	if (fields.status !== 'blocked' || item.status !== 'blocked') return false;
	const reason = typeof item.blocked_reason === 'string' ? item.blocked_reason : '';
	return Boolean(item.needs_daniel) || waitingOnCosPattern.test(reason);
}

function persistChiefEntry(ctx: ScanContext, entry: EnqueueEntry): boolean {
	const payloadJson = JSON.stringify({ event_id: entry.id, ...entry.payload });
	const addedInbox = insertInbox(ctx, entry, payloadJson);
	if (!ctx.hasWebhook) return addedInbox;
	const addedOutbox = insertOutbox(ctx, entry, payloadJson);
	return addedInbox || addedOutbox;
}

function insertInbox(ctx: ScanContext, entry: EnqueueEntry, payloadJson: string): boolean {
	const exists = ctx.sql.exec('SELECT 1 FROM chief_inbox WHERE id = ?', entry.id).toArray().length;
	if (exists > 0) return false;
	ctx.sql.exec(
		'INSERT INTO chief_inbox(id, kind, item_id, payload, created_at) VALUES (?, ?, ?, ?, ?)',
		entry.id,
		entry.kind,
		entry.itemId,
		payloadJson,
		ctx.now
	);
	return true;
}

function insertOutbox(ctx: ScanContext, entry: EnqueueEntry, payloadJson: string): boolean {
	const exists = ctx.sql.exec('SELECT 1 FROM chief_outbox WHERE id = ?', entry.id).toArray().length;
	if (exists > 0) return false;
	ctx.sql.exec(
		`INSERT INTO chief_outbox(
			id, kind, item_id, payload, status, attempts, next_at, created_at, fence_generation
		 ) VALUES (?, ?, ?, ?, 'pending', 0, ?, ?, ?)`,
		entry.id,
		entry.kind,
		entry.itemId,
		payloadJson,
		ctx.now,
		ctx.now,
		ctx.generation
	);
	return true;
}

function readItemState(sql: SqlStorage, itemId: string): Record<string, unknown> {
	const found = sql
		.exec<{ state: string }>('SELECT state FROM items WHERE id = ?', itemId)
		.toArray()[0];
	return found ? safeJson(found.state) : {};
}

function buildPayload(
	kind: ChiefAlertKind,
	itemId: string,
	item: Record<string, unknown>,
	extra: Record<string, unknown>
): Record<string, unknown> {
	return {
		event: kind,
		to: 'chief_of_staff',
		item_id: itemId,
		title: typeof item.title === 'string' ? item.title : null,
		status: typeof item.status === 'string' ? item.status : null,
		needs_daniel: Boolean(item.needs_daniel) && !item.resolved,
		question: typeof item.question === 'string' ? item.question : null,
		blocked_reason: typeof item.blocked_reason === 'string' ? item.blocked_reason : null,
		...extra
	};
}

function safeJson(text: string): Record<string, unknown> {
	try {
		const parsed = JSON.parse(text) as unknown;
		return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
			? (parsed as Record<string, unknown>)
			: {};
	} catch {
		return {};
	}
}

function chiefNote(row: StoredOpRow, text: string) {
	const cloud = row.node === 'claude-cloud' ? cloudMessage.exec(text) : null;
	if (cloud && cloud[1].startsWith(row.item_id + '-')) return cloud;
	return cosNotePattern.exec(text);
}
