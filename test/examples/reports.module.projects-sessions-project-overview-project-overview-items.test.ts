import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	compareItems,
	toCallout,
	toOverviewItem
} from '../../packages/reports/src/lib/projects-sessions/project-overview/projectOverviewItems';
import type { OverviewItem } from '../../packages/reports/src/lib/projects-sessions/project-overview/projectOverview.types';
import type { IncludedTrackerItem } from '../../packages/reports/src/lib/projects-sessions/project-overview/projectOverviewTracker.types';

const now = Date.parse('2026-11-29T12:00:00.000Z');

function record(
	id: string,
	updated_at: string,
	status: IncludedTrackerItem['status'] = 'in_progress',
	due?: string | null
): IncludedTrackerItem {
	return { id, title: `Work ${id}`, agent: 'reports', status, updated_at, due };
}

test('Normalizes dates and retains due information', () => {
	const input = [
		{
			record: record('due', '2026-11-28T12:00:00-05:00', 'open', '2026-12-01T09:30:00-05:00'),
			live: false,
			now
		},
		{ record: record('no-due', '2026-11-29T10:00:00-02:00', 'open', null), live: true, now }
	];
	const output = input.map(({ record: item, live, now: timestamp }) =>
		toOverviewItem(item, live, timestamp)
	);
	expect(output.map(({ updatedAt, due }) => ({ updatedAt, due }))).toEqual([
		{ updatedAt: '2026-11-28T17:00:00.000Z', due: '2026-12-01T14:30:00.000Z' },
		{ updatedAt: '2026-11-29T12:00:00.000Z', due: null }
	]);
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-project-overview-project-overview-items',
			symbol: 'toOverviewItem',
			state: 'normalizes-dates-and-retains-due-information',
			evidence: 'examples-cases',
			file: 'normalizes-dates-and-retains-due-information.json'
		},
		[{ name: 'work with offset timestamps and absent due date', input, output }]
	);
});

test('Marks inactive in-progress work stale after one day', () => {
	const input = [
		{ record: record('boundary', '2026-11-28T12:00:00.000Z'), live: false },
		{ record: record('older', '2026-11-28T11:59:59.999Z'), live: false },
		{ record: record('live', '2026-11-20T12:00:00.000Z'), live: true },
		{ record: record('open', '2026-11-20T12:00:00.000Z', 'open'), live: false }
	];
	const output = input.map(({ record: item, live }) => toOverviewItem(item, live, now));
	expect(output.map(({ id, stale }) => ({ id, stale }))).toEqual([
		{ id: 'boundary', stale: false },
		{ id: 'older', stale: true },
		{ id: 'live', stale: false },
		{ id: 'open', stale: false }
	]);
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-project-overview-project-overview-items',
			symbol: 'toOverviewItem',
			state: 'marks-inactive-in-progress-work-stale-after-one-day',
			evidence: 'examples-cases',
			file: 'marks-inactive-in-progress-work-stale-after-one-day.json'
		},
		[
			{
				name: 'boundary, older, live and open work at a fixed time',
				input: { now, rows: input },
				output
			}
		]
	);
});

test('Orders live rows before date and identifier ties', () => {
	const rows: OverviewItem[] = [
		{ id: 'z', due: '2026-12-02T00:00:00.000Z', live: false },
		{ id: 'b', due: '2026-12-01T00:00:00.000Z', live: false },
		{ id: 'a', due: '2026-12-01T00:00:00.000Z', live: false },
		{ id: 'c', due: null, live: true }
	].map(({ id, due, live }) => ({
		id,
		title: id,
		status: 'open',
		updatedAt: '2026-11-29T00:00:00.000Z',
		due,
		live,
		stale: false
	}));
	const output = [...rows].sort(compareItems);
	expect(output.map(({ id }) => id)).toEqual(['c', 'a', 'b', 'z']);
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-project-overview-project-overview-items',
			symbol: 'toOverviewItem',
			state: 'orders-live-rows-before-date-and-identifier-ties',
			evidence: 'examples-cases',
			file: 'orders-live-rows-before-date-and-identifier-ties.json'
		},
		[
			{
				name: 'live row, equal due dates, distinct identifiers and no due date',
				input: rows,
				output
			}
		]
	);
});

test('Uses the title if a callout has no text', () => {
	const item = record('callout', '2026-11-29T11:00:00.000Z');
	const input = [
		{ record: item, text: undefined, live: false, now },
		{ record: item, text: 'Please review this', live: false, now }
	];
	const output = input.map(({ record: source, text, live, now: timestamp }) =>
		toCallout(source, text, live, timestamp)
	);
	expect(output.map(({ item: display, text }) => ({ id: display.id, text }))).toEqual([
		{ id: 'callout', text: 'Work callout' },
		{ id: 'callout', text: 'Please review this' }
	]);
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-project-overview-project-overview-items',
			symbol: 'toOverviewItem',
			state: 'uses-the-title-if-a-callout-has-no-text',
			evidence: 'examples-cases',
			file: 'uses-the-title-if-a-callout-has-no-text.json'
		},
		[{ name: 'callout with no text and callout with an explicit reason', input, output }]
	);
});
