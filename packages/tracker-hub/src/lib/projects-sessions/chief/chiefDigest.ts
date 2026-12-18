import type { DigestEntry, StoredItemRow } from './chiefAlerts.types';
import { readChiefMeta, writeChiefMeta } from './chiefAlertsSchema';

/** Build the next due scheduled digest entry if the slot has arrived (or forced). */
export function nextScheduledDigest(input: {
	sql: SqlStorage;
	node: string;
	now: number;
	digestIntervalMs: number;
	forceDigest?: boolean;
}): DigestEntry | undefined {
	const { sql, node, now, digestIntervalMs, forceDigest } = input;
	const rawNext = readChiefMeta(sql, 'next_digest_at');
	if (!rawNext) {
		const initial = forceDigest ? now : now + digestIntervalMs;
		writeChiefMeta(sql, 'next_digest_at', String(initial));
		if (!forceDigest) return undefined;
	}
	const slotAt = Number(readChiefMeta(sql, 'next_digest_at') ?? String(now));
	if (!forceDigest && now < slotAt) return undefined;
	const digestSlot = forceDigest ? Math.min(slotAt, now) : slotAt;
	const items = collectDigestItems(sql);
	const sent = Number(readChiefMeta(sql, 'digests_sent') ?? '0') + 1;
	const steps = Math.floor(Math.max(0, now - digestSlot) / digestIntervalMs) + 1;
	writeChiefMeta(sql, 'next_digest_at', String(digestSlot + steps * digestIntervalMs));
	writeChiefMeta(sql, 'digests_sent', String(sent));
	const id = `digest|${digestSlot}`;
	return {
		id,
		kind: 'digest',
		itemId: null,
		payload: {
			event_id: id,
			event: 'digest',
			to: 'chief_of_staff',
			digest_number: sent,
			slot_at: new Date(digestSlot).toISOString(),
			generated_at: new Date(now).toISOString(),
			node,
			items,
			text: formatDigestText(items, sent)
		}
	};
}

function collectDigestItems(sql: SqlStorage): Array<Record<string, unknown>> {
	const rows = sql.exec<StoredItemRow>('SELECT id, state FROM items ORDER BY id').toArray();
	const items: Array<Record<string, unknown>> = [];
	for (const row of rows) {
		const state = safeJson(row.state);
		if (Boolean(state.deleted) || state.status === 'ignored') continue;
		if (state.needs_daniel && !state.resolved && !state.chief_review) {
			items.push(digestLine('needs_daniel', row.id, state));
		} else if (state.status === 'blocked') {
			items.push(digestLine('blocked', row.id, state));
		}
	}
	return items;
}

function digestLine(kind: string, id: string, state: Record<string, unknown>) {
	return {
		event: kind,
		item_id: id,
		title: typeof state.title === 'string' ? state.title : null,
		status: typeof state.status === 'string' ? state.status : null,
		needs_daniel: Boolean(state.needs_daniel) && !state.resolved,
		question: typeof state.question === 'string' ? state.question : null,
		reason: typeof state.blocked_reason === 'string' ? state.blocked_reason : null
	};
}

function formatDigestText(items: readonly Record<string, unknown>[], digestNumber: number): string {
	if (items.length === 0) return `Tracker digest #${digestNumber}: no items need attention.`;
	const parts = items.slice(0, 10).map((entry) => {
		const label = String(entry.event).toUpperCase();
		const id = String(entry.item_id ?? '').slice(0, 6);
		const title = String(entry.title ?? '');
		return `${label} [${id}]: ${title}`;
	});
	return `Tracker digest #${digestNumber}: ${parts.join(' | ')}`;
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
