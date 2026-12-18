import type {
	ItemSqlRow,
	NoteSqlRow,
	PhoneTrackerRow,
	RunSqlRow,
	StoredPhoneItem
} from './phoneReplica.types';
import {
	computeAttentionRevision,
	isPrivateReviewNote,
	projectFlag,
	projectPlanning,
	readFlagState
} from './phoneReplicaProjectionMeta';
import { clockTime, excerptText, phoneDate, sha256Hex } from './phoneReplicaSanitize';

const dayMs = 86_400_000;
const validItemId = /^[a-z0-9_-]{1,80}$/;
const validStatuses = new Set(['open', 'in_progress', 'blocked', 'done', 'ignored']);
const validRunStates = new Set(['queued', 'running', 'verifying', 'observed', 'finished']);
const validRunOutcomes = new Set([
	'done',
	'failed',
	'rejected',
	'blocked',
	'timed_out',
	'abandoned'
]);

export function readVisiblePhoneItem(
	sql: SqlStorage,
	id: string,
	now: number
): StoredPhoneItem | undefined {
	if (!validItemId.test(id)) return undefined;
	const row = sql
		.exec<ItemSqlRow>('SELECT id, state, clocks, updated_at FROM items WHERE id = ?', id)
		.toArray()[0];
	if (!row) return undefined;
	const item = decodeStoredItem(row);
	return isVisibleItem(item, new Date(now - 30 * dayMs).toISOString()) ? item : undefined;
}

export function readVisiblePhoneItems(sql: SqlStorage, now: number): StoredPhoneItem[] {
	const cutoff = new Date(now - 30 * dayMs).toISOString();
	const rows = sql
		.exec<ItemSqlRow>('SELECT id, state, clocks, updated_at FROM items')
		.toArray()
		.map(decodeStoredItem)
		.filter((item) => isVisibleItem(item, cutoff));
	rows.sort(compareVisibleItems);
	return rows.slice(0, 2000);
}

export async function projectPhoneReplicaRows(
	sql: SqlStorage,
	now: number
): Promise<PhoneTrackerRow[]> {
	const items = readVisiblePhoneItems(sql, now);
	const runsByItem = readPhoneRuns(sql, new Set(items.map((item) => item.id)));
	const projected: PhoneTrackerRow[] = [];
	for (const item of items) {
		const notes = readPhoneNotes(sql, item.id);
		projected.push(await projectItem(item, notes, runsByItem.get(item.id) ?? []));
	}
	return projected;
}

async function projectItem(
	item: StoredPhoneItem,
	notes: NoteSqlRow[],
	runs: PhoneTrackerRow['runs']
): Promise<PhoneTrackerRow> {
	const { state } = item;
	const { stage, planning } = projectPlanning(state);
	const titleSource =
		typeof state.title === 'string' && state.title.length <= 16384 ? state.title : '';
	const rawProject =
		typeof state.project === 'string' && state.project ? state.project : String(state.agent ?? '');
	return {
		id: item.id,
		title: excerptText(titleSource, 240),
		project: excerptText(rawProject.length <= 1024 ? rawProject : '', 120),
		status: String(state.status),
		stage,
		planning,
		updatedAt: phoneDate(item.updatedAt),
		dueAt: phoneDate(state.due),
		attentionRevision: await computeAttentionRevision(item),
		notes: await projectNotes(notes),
		flag: projectFlag(item),
		runs
	};
}

async function projectNotes(notes: NoteSqlRow[]): Promise<PhoneTrackerRow['notes']> {
	const projected: PhoneTrackerRow['notes'] = [];
	for (const note of notes) {
		if (!note.text || isPrivateReviewNote(note.text)) continue;
		projected.push({
			id: await sha256Hex(note.hlc),
			author: excerptText(note.author, 80),
			at: clockTime(note.hlc) ?? '1970-01-01T00:00:00.000Z',
			text: excerptText(note.text, 512)
		});
	}
	return projected;
}

function readPhoneNotes(sql: SqlStorage, itemId: string): NoteSqlRow[] {
	return sql
		.exec<NoteSqlRow>(
			`SELECT notes.hlc, coalesce(ops.actor, notes.node) AS author,
				CASE WHEN length(notes.text) <= 16384 THEN notes.text ELSE NULL END AS text
			 FROM item_notes AS notes LEFT JOIN ops ON ops.op_id = notes.hlc
			 WHERE notes.item_id = ? ORDER BY notes.hlc DESC LIMIT 10`,
			itemId
		)
		.toArray();
}

function readPhoneRuns(
	sql: SqlStorage,
	itemIds: ReadonlySet<string>
): Map<string, PhoneTrackerRow['runs']> {
	const byItem = new Map<string, PhoneTrackerRow['runs']>();
	if (itemIds.size === 0) return byItem;
	const rows = sql.exec<RunSqlRow>('SELECT id, node, payload FROM runs').toArray();
	for (const row of rows) {
		const entry = parseRunEntry(row, itemIds);
		if (!entry) continue;
		const list = byItem.get(entry.itemId) ?? [];
		list.push(entry.run);
		byItem.set(entry.itemId, list);
	}
	for (const [itemId, list] of byItem) {
		list.sort((left, right) => (right.queuedAt ?? 0) - (left.queuedAt ?? 0));
		byItem.set(itemId, list.slice(0, 5));
	}
	return byItem;
}

function parseRunEntry(
	row: RunSqlRow,
	itemIds: ReadonlySet<string>
): { itemId: string; run: PhoneTrackerRow['runs'][number] } | undefined {
	const payload = JSON.parse(row.payload) as Record<string, unknown>;
	const itemId = stringOrEmpty(payload.item_id);
	const state = stringOrEmpty(payload.state);
	if (!itemIds.has(itemId) || !validRunStates.has(state)) return undefined;
	const outcome =
		typeof payload.outcome === 'string' && validRunOutcomes.has(payload.outcome)
			? payload.outcome
			: null;
	return {
		itemId,
		run: {
			id: String(payload.id ?? row.id),
			origin: excerptText(stringOrEmpty(payload.node) || row.node, 80),
			state,
			outcome,
			queuedAt: numberOrNull(payload.queued_at),
			startedAt: numberOrNull(payload.started_at),
			endedAt: numberOrNull(payload.ended_at)
		}
	};
}

function stringOrEmpty(value: unknown): string {
	return typeof value === 'string' ? value : '';
}

function numberOrNull(value: unknown): number | null {
	return typeof value === 'number' ? value : null;
}

function decodeStoredItem(row: ItemSqlRow): StoredPhoneItem {
	return {
		id: row.id,
		state: JSON.parse(row.state) as Record<string, unknown>,
		clocks: JSON.parse(row.clocks) as Record<string, string>,
		updatedAt: row.updated_at
	};
}

function isVisibleItem(item: StoredPhoneItem, cutoff: string): boolean {
	const { state } = item;
	const status = stringOrEmpty(state.status);
	if (!validItemId.test(item.id) || state.deleted || state.sensitive) return false;
	if (typeof state.title !== 'string' || !validStatuses.has(status)) return false;
	return status !== 'done' && status !== 'ignored' ? true : isRetainedClosedItem(item, cutoff);
}

function isRetainedClosedItem(item: StoredPhoneItem, cutoff: string): boolean {
	const flag = readFlagState(item);
	return (flag.needsDaniel === 1 && flag.resolved === 0) || (item.updatedAt ?? '') >= cutoff;
}

function compareVisibleItems(left: StoredPhoneItem, right: StoredPhoneItem): number {
	const leftDone = isClosedUnflagged(left) ? 1 : 0;
	const rightDone = isClosedUnflagged(right) ? 1 : 0;
	if (leftDone !== rightDone) return leftDone - rightDone;
	const updated = (right.updatedAt ?? '').localeCompare(left.updatedAt ?? '');
	return updated !== 0 ? updated : left.id.localeCompare(right.id);
}

function isClosedUnflagged(item: StoredPhoneItem): boolean {
	const status = String(item.state.status);
	const flag = readFlagState(item);
	return (
		(status === 'done' || status === 'ignored') && !(flag.needsDaniel === 1 && flag.resolved === 0)
	);
}
