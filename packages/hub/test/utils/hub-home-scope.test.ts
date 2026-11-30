import { describe, expect, test } from 'vitest';
import {
	areaCounts,
	areaOf,
	areaTag,
	homeScopes,
	inHomeScope,
	parseHomeScope,
	reminderArea,
	scopedRows,
	showsAreaTags
} from '../../../reports/src/lib/projects-sessions/hub-home/homeScope';
import type { HomeAreaRow } from '../../../reports/src/lib/projects-sessions/hub-home/homeScope.types';

const rows: (HomeAreaRow & { id: string })[] = [
	{ id: 'older', area: undefined },
	{ id: 'office', area: 'work' },
	{ id: 'family', area: 'personal' },
	{ id: 'chores', area: 'personal' }
];
const ids = (list: { id: string }[]) => list.map((row) => row.id);

describe('the stored choice', () => {
	test('a known choice is kept and anything else shows both', () => {
		expect(homeScopes.map((scope) => parseHomeScope(scope))).toEqual(['work', 'personal', 'both']);
		for (const unknown of [undefined, null, '', 'Work', 'all', 3, { scope: 'work' }, ['work']])
			expect(parseHomeScope(unknown)).toBe('both');
	});
});

describe('the area of a row', () => {
	test('a row from an older publisher names no area and is work', () => {
		expect(rows.map(areaOf)).toEqual(['work', 'work', 'personal', 'personal']);
		expect(areaOf({})).toBe('work');
	});

	test('a reminder takes its group, and one without a group is personal', () => {
		expect(reminderArea({ group: 'work' })).toBe('work');
		expect(reminderArea({ group: 'personal' })).toBe('personal');
		expect(reminderArea({})).toBe('personal');
	});
});

describe('what the switch shows', () => {
	test('Work and Personal list one area in the order given; Both lists every row', () => {
		expect(ids(scopedRows(rows, 'work'))).toEqual(['older', 'office']);
		expect(ids(scopedRows(rows, 'personal'))).toEqual(['family', 'chores']);
		expect(scopedRows(rows, 'both')).toBe(rows);
		expect(scopedRows([], 'personal')).toEqual([]);
	});

	test('each choice shows its own area, and Both shows the two', () => {
		expect(inHomeScope('work', 'work')).toBe(true);
		expect(inHomeScope('work', 'personal')).toBe(false);
		expect(inHomeScope('personal', 'work')).toBe(false);
		expect(inHomeScope('personal', 'personal')).toBe(true);
		expect([inHomeScope('both', 'work'), inHomeScope('both', 'personal')]).toEqual([true, true]);
	});

	test('counts are of the whole list, whatever the switch shows', () => {
		expect(areaCounts(rows)).toEqual({ work: 2, personal: 2 });
		expect(areaCounts([])).toEqual({ work: 0, personal: 0 });
	});

	test('a row carries its tag only where both kinds are listed together', () => {
		expect(homeScopes.map(showsAreaTags)).toEqual([false, false, true]);
		expect(areaTag('both', 'work')).toBe('work');
		expect(areaTag('both', 'personal')).toBe('personal');
		expect(areaTag('work', 'work')).toBeUndefined();
		expect(areaTag('personal', 'personal')).toBeUndefined();
	});
});
