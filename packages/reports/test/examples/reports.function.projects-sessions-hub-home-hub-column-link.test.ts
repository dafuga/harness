import { test } from 'vitest';
import { expect } from '../../../../test/verificationExpect';
import { recordExampleCases } from '../../../../test/support/recordExampleCases';
import {
	columnLink,
	readColumnLink
} from '../../src/components/projects-sessions/hub-home/hubColumnLink';

const UNIT_ID = 'reports.function.projects-sessions-hub-home-hub-column-link';
const ids = ['todo', 'progress', 'blocked', 'done'] as const;

test('A column and card make a shareable board link', () => {
	const cases = [
		{ name: 'Column only', input: { column: 'progress', card: null }, output: '#board=progress' },
		{
			name: 'Column with a card',
			input: { column: 'blocked', card: 'task/42' },
			output: '#board=blocked&card=task%2F42'
		},
		{ name: 'Empty card is left out', input: { column: 'done', card: '' }, output: '#board=done' },
		{ name: 'Null card is left out', input: { column: 'done', card: null }, output: '#board=done' }
	];
	for (const c of cases) {
		expect(columnLink(ids, c.input.column as (typeof ids)[number], c.input.card)).toBe(c.output);
	}
	expect(() => columnLink(ids, 'archive' as never, null)).toThrow(RangeError);
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'columnLink',
			state: 'a-column-and-card-make-a-shareable-board-link',
			evidence: 'examples-cases',
			file: 'a-column-and-card-make-a-shareable-board-link.json'
		},
		[
			...cases,
			{
				name: 'Unknown column throws',
				input: { column: 'archive', card: null },
				output: 'RangeError'
			}
		]
	);
});

test('A board link reads back its column and card', () => {
	const cases = [
		{
			name: 'Column and card',
			input: '#board=blocked&card=task%2F42',
			output: { column: 'blocked', card: 'task/42' }
		},
		{ name: 'No leading hash', input: 'board=todo', output: { column: 'todo', card: null } },
		{ name: 'Empty card', input: '#board=done&card=', output: { column: 'done', card: null } },
		{
			name: 'Other parameters ignored',
			input: '#x=1&board=progress&y=2',
			output: { column: 'progress', card: null }
		}
	];
	for (const c of cases) expect(readColumnLink(ids, c.input)).toEqual(c.output);
	const trips = [
		{ column: 'todo', card: null },
		{ column: 'blocked', card: 'task/42' },
		{ column: 'done', card: 'a b&c' }
	] as const;
	const roundTrips = trips.map((t) => ({
		name: `Round trip ${t.column}`,
		input: columnLink(ids, t.column, t.card),
		output: { column: t.column, card: t.card }
	}));
	for (const c of roundTrips) expect(readColumnLink(ids, c.input)).toEqual(c.output);
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'readColumnLink',
			state: 'a-board-link-reads-back-its-column-and-card',
			evidence: 'examples-cases',
			file: 'a-board-link-reads-back-its-column-and-card.json'
		},
		[...cases, ...roundTrips]
	);
});

test('Links without a known column read as nothing', () => {
	const cases = ['', '#', '#card=abc', '#board=archive', '#board=Blocked', '#board='].map((h) => ({
		name: `No column in '${h}'`,
		input: h,
		output: null
	}));
	for (const c of cases) expect(readColumnLink(ids, c.input)).toBeNull();
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'readColumnLink',
			state: 'links-without-a-known-column-read-as-nothing',
			evidence: 'examples-cases',
			file: 'links-without-a-known-column-read-as-nothing.json'
		},
		cases
	);
});
