// @harness-uid u_4jznnybpbw
import type { TrackerItemListFilters } from '../TrackerItemReadRepository.types';
import {
	trackerPlanningStageSql,
	trackerStage
} from '../../../utils/projects-sessions/trackerPlanning';
import { TrackerItemReadError } from './TrackerItemReadError';

const filterColumns = ['kind', 'owner', 'agent', 'parent'] as const;
const itemStatuses = new Set(['open', 'in_progress', 'blocked', 'done', 'ignored']);

/** SQL predicate for items whose reminder window is currently due or unset. */
export const visibleAttention = '(remind_at IS NULL OR remind_at <= ?)';

/** Append parked-window and flagged attention predicates for Tracker item lists. */
export function addAttentionFilters(
	filters: TrackerItemListFilters,
	nowMs: number,
	where: string[],
	values: string[]
) {
	const now = new Date(nowMs).toISOString();
	if (queryFlag(filters.flagged)) {
		where.push('needs_daniel = 1 AND resolved = 0', visibleAttention);
		values.push(now);
	}
	if (filters.status !== 'all') {
		where.push('(parked_until IS NULL OR parked_until <= ?)');
		values.push(now);
	}
}

/** Append chased and status filter predicates for Tracker item lists. */
export function addStatusFilter(
	filters: TrackerItemListFilters,
	where: string[],
	values: string[],
	activeStatus: string
) {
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

/** Append column equality and planning-stage predicates for Tracker item lists. */
export function addFieldFilters(
	filters: TrackerItemListFilters,
	where: string[],
	values: string[]
) {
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

/** Parse a boolean-like CLI or HTTP query parameter flag. */
export function queryFlag(value: string | boolean | undefined): boolean {
	return value === true || value === '1' || value === 'true';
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
