// @harness-uid u_xba7ieg4je
import { trackerRecentCompletionMs } from '../../utils/projects-sessions/checkTrackerItem';
import type { SqliteDatabase } from '../../core/development-tooling/sqliteTypes';
import { uncachedNoteReader } from './tracker-item-read-repository/trackerNoteCache';
import type { TrackerNoteReader } from './tracker-item-read-repository/trackerNoteCache.types';
import { TrackerRunReadRepository } from './TrackerRunReadRepository';
import { submittedTitleSql } from './tracker-operation-repository/localTrackerOperation';
import { TrackerItemReadError } from './tracker-item-read-repository/TrackerItemReadError';
import { readUrgentTrackerWorkstreams } from './tracker-item-read-repository/readUrgentTrackerWorkstreams';
import { buildTrackerDigest } from './tracker-item-read-repository/buildTrackerDigest';
import {
	buildTrackerBriefDigest,
	formatTrackerBriefDigest
} from './tracker-item-read-repository/formatTrackerBriefDigest';
import { formatTrackerDigest } from './tracker-item-read-repository/formatTrackerDigest';
import { readTrackerProjectStatuses } from './tracker-item-read-repository/summarizeTrackerProjects';
import { serializeTrackerItem } from './tracker-item-read-repository/serializeTrackerItem';
import type {
	TrackerDigest,
	TrackerItem,
	TrackerItemListFilters,
	TrackerItemRow
} from './TrackerItemReadRepository.types';
import { isTrackerTaskType } from '../../utils/agents-providers/trackerTaskType';
import {
	trackerPlanningStageSql,
	trackerStage
} from '../../utils/projects-sessions/trackerPlanning';

const itemChases =
	'items i LEFT JOIN tracker_item_chases ON chase_item_id = id LEFT JOIN tracker_item_areas ON area_item_id = id' +
	' LEFT JOIN tracker_item_map_progress ON map_item_id = id';
// Native adapter creation journals the source ID as actor. A manual source stays manual
// even when an older replica supplied its creation before reason fields existed.
export const trackerManualIntakeProjection = `CASE WHEN i.schedule_off = '1' AND EXISTS (
	SELECT 1 FROM tracker_legacy_adapter_manual m
	WHERE m.op_id = json_extract(i.clocks, '$.created_at') AND m.item_id = i.id
) THEN 1 ELSE 0 END AS legacy_adapter_manual`;

const itemProjection = `*, ${trackerManualIntakeProjection}`;
const titledItemProjection = `${itemProjection}, ${submittedTitleSql('i')} AS submitted_title`;
const activeStatus = "status NOT IN ('done', 'ignored')";
const visibleItems = 'deleted = 0 AND title IS NOT NULL';
const visibleAttention = '(remind_at IS NULL OR remind_at <= ?)';
const filterColumns = ['kind', 'owner', 'agent', 'parent'] as const;
const itemStatuses = new Set(['open', 'in_progress', 'blocked', 'done', 'ignored']);
const defaultTimeZone = 'Europe/Lisbon';
const activeItems = `${visibleItems} AND ${activeStatus}`;
/** Read public Tracker items and digests from an initialized SQLite store. */
export class TrackerItemReadRepository {
	constructor(
		private readonly database: SqliteDatabase,
		private readonly now: () => number = Date.now,
		private readonly noteReader?: TrackerNoteReader
	) {}

	/** Prefer an exact live ID, then resolve an unambiguous prefix. */
	get(idOrPrefix: string): TrackerItem {
		const notes = resolveNotes(this.database, this.noteReader);
		return serializeTrackerItem(this.resolve(idOrPrefix), notes, this.now());
	}

	/** Read a committed item, including a tombstone, without prefix matching. */
	getStored(id: string): TrackerItem {
		const row = this.raw(id);
		if (!row) throw new TrackerItemReadError(`no item "${id}"`, 404);
		return serializeTrackerItem(row, resolveNotes(this.database, this.noteReader), this.now());
	}

	/** Read rows needed by duplicate probing and mutation planning. */
	candidates(now: number = this.now()): TrackerItemRow[] {
		return this.database
			.prepare(
				`SELECT *, ${submittedTitleSql('items')} AS submitted_title FROM items WHERE ${visibleItems} AND
				 (status <> 'done' OR updated_at >= ?
				   OR (next_step IS NOT NULL AND needs_daniel = 1 AND resolved = 0))`
			)
			.all(new Date(now - trackerRecentCompletionMs).toISOString()) as TrackerItemRow[];
	}
	/** Return the item array used by the Tracker loopback list endpoint. */
	list(
		filters: TrackerItemListFilters = {},
		nowMs: number = this.now(),
		includeNotes?: (row: TrackerItemRow) => boolean
	): TrackerItem[] {
		const where = [visibleItems];
		const values: string[] = [];
		addStatusFilter(filters, where, values);
		const taskType = isTrackerTaskType(filters.kind) ? filters.kind : undefined;
		addFieldFilters(taskType ? { ...filters, kind: undefined } : filters, where, values);
		if (queryFlag(filters.flagged)) {
			where.push(
				'needs_daniel = 1 AND resolved = 0',
				visibleAttention,
				'(parked_until IS NULL OR parked_until <= ?)'
			);
			const now = new Date(nowMs).toISOString();
			values.push(now, now);
		}
		if (queryFlag(filters.recurring)) where.push('every IS NOT NULL');
		const limit = Number(filters.limit) || 500;
		const rows = this.database
			.prepare(
				`SELECT ${itemProjection} FROM ${itemChases} WHERE ${where.join(' AND ')}
				 ORDER BY (due IS NULL), due, created_at LIMIT ?`
			)
			.all(...values, taskType ? -1 : limit) as TrackerItemRow[];
		const notes = resolveNotes(this.database, this.noteReader);
		const notesFor = (row: TrackerItemRow) => (includeNotes?.(row) === false ? undefined : notes);
		const items = rows.map((row) => serializeTrackerItem(row, notesFor(row), nowMs));
		// An inferred task type exists only after reading, so that filter and its limit apply here.
		return taskType ? items.filter((item) => item.task_type === taskType).slice(0, limit) : items;
	}

	/** Build the digest with an explicit clock and the store's configured time zone. */
	digest(nowMs: number, timeZone: string = defaultTimeZone): TrackerDigest {
		const rows = this.database
			.prepare(
				`SELECT ${itemProjection} FROM ${itemChases} WHERE ${visibleItems} AND (
					chased_count > 0 OR (${activeStatus} AND ${visibleAttention})
					OR (status <> 'ignored' AND needs_daniel = 1 AND resolved = 0)
					OR (status IN ('open','in_progress') AND auto IS NOT NULL)
				)`
			)
			.all(new Date(nowMs).toISOString()) as TrackerItemRow[];
		const digest = buildTrackerDigest(rows, nowMs, timeZone, {
			runs: new TrackerRunReadRepository(this.database, ''),
			projects: readTrackerProjectStatuses(this.database, activeItems, nowMs),
			doneIds: readDoneItemIds(this.database)
		});
		const urgent_workstreams = readUrgentTrackerWorkstreams(this.database, nowMs);
		return urgent_workstreams ? { ...digest, urgent_workstreams } : digest;
	}

	/** Build the compact brief digest: project counts, in-progress and flagged items only. */
	digestBrief(nowMs: number, timeZone: string = defaultTimeZone) {
		const active = this.list({ status: 'in_progress', limit: -1 }, nowMs);
		return buildTrackerBriefDigest(this.digest(nowMs, timeZone), active);
	}
	/** Format a digest using the legacy CLI section order or the compact brief layout. */
	digestText(nowMs: number, timeZone: string = defaultTimeZone, brief = false): string {
		if (brief) return formatTrackerBriefDigest(this.digestBrief(nowMs, timeZone));
		return formatTrackerDigest(this.digest(nowMs, timeZone));
	}

	resolve(idOrPrefix: string): TrackerItemRow {
		const id = String(idOrPrefix || '')
			.trim()
			.toLowerCase();
		if (!id) throw new TrackerItemReadError('item id required');
		const exact = this.raw(id);
		if (exact && !exact.deleted) return exact;
		const rows = this.database
			.prepare(
				`SELECT ${titledItemProjection} FROM ${itemChases} WHERE id LIKE ? || '%' AND deleted = 0 LIMIT 2`
			)
			.all(id) as TrackerItemRow[];
		if (!rows.length) throw new TrackerItemReadError(`no item "${id}"`, 404);
		if (rows.length > 1)
			throw new TrackerItemReadError(`"${id}" is ambiguous; use more characters`);
		return rows[0];
	}

	private raw(id: string): TrackerItemRow | undefined {
		const sql = `SELECT ${titledItemProjection} FROM ${itemChases} WHERE id = ?`;
		return this.database.prepare(sql).get(id) as TrackerItemRow | undefined;
	}
}

function resolveNotes(database: SqliteDatabase, cached?: TrackerNoteReader): TrackerNoteReader {
	return (
		cached ??
		uncachedNoteReader(
			database.prepare('SELECT hlc, node, text FROM item_notes WHERE item_id = ? ORDER BY hlc')
		)
	);
}

function readDoneItemIds(database: SqliteDatabase): string[] {
	return (
		database.prepare("SELECT id FROM items WHERE deleted = 0 AND status = 'done'").all() as {
			id: string;
		}[]
	).map((row) => row.id);
}

function addStatusFilter(filters: TrackerItemListFilters, where: string[], values: string[]) {
	const { status } = filters;
	if (queryFlag(filters.chased)) where.push('chased_count > 0');
	if (!status) {
		if (queryFlag(filters.flagged)) where.push("status <> 'ignored'");
		else if (!queryFlag(filters.chased)) where.push(activeStatus);
	} else if (status !== 'all') {
		where.push('status = ?');
		values.push(normalizeStatus(status));
	}
}

function addFieldFilters(filters: TrackerItemListFilters, where: string[], values: string[]) {
	for (const column of filterColumns) {
		const value = filters[column];
		if (!value) continue;
		where.push(`${column} = ?`);
		values.push(String(value));
	}
	if (filters.stage !== undefined) {
		where.push(trackerPlanningStageSql + ' = ?');
		values.push(trackerStage(filters.stage));
	}
}

function normalizeStatus(value: string): string {
	const normalized = String(value)
		.toLowerCase()
		.replace(/[\s-]+/g, '_');
	const status = normalized === 'inprogress' ? 'in_progress' : normalized;
	if (!itemStatuses.has(status)) {
		throw new TrackerItemReadError('status must be open, in_progress, blocked, done or ignored');
	}
	return status;
}

function queryFlag(value: string | boolean | undefined): boolean {
	return value === true || value === '1' || value === 'true';
}

export type { TrackerDigest, TrackerItem, TrackerItemListFilters };
