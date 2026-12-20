import {
	trackerPlanningStageSql,
	trackerStage
} from '../../../utils/projects-sessions/trackerPlanning';
import type { TrackerItemListFilters } from '../TrackerItemReadRepository.types';
import { TrackerItemReadError } from './TrackerItemReadError';

const activeStatus = "status NOT IN ('done', 'ignored')";
const filterColumns = ['kind', 'owner', 'agent', 'parent'] as const;
const itemStatuses = new Set(['open', 'in_progress', 'blocked', 'done', 'ignored']);

export function addStatusFilter(
	filters: TrackerItemListFilters,
	where: string[],
	values: string[]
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

export function normalizeStatus(value: string): string {
	const normalized = String(value)
		.toLowerCase()
		.replace(/[\s-]+/g, '_');
	const status = normalized === 'inprogress' ? 'in_progress' : normalized;
	if (!itemStatuses.has(status)) {
		throw new TrackerItemReadError('status must be open, in_progress, blocked, done or ignored');
	}
	return status;
}

export function queryFlag(value: string | boolean | undefined): boolean {
	return value === true || value === '1' || value === 'true';
}
