import { test } from 'vitest';
import { expect } from '../../../../test/verificationExpect';
import { recordExampleCases } from '../../../../test/support/recordExampleCases';
import {
	swipeColumn,
	swipeDirection
} from '../../src/components/projects-sessions/hub-home/hubBoardSwipe';

const UNIT_ID = 'reports.function.projects-sessions-hub-home-hub-board-swipe';

test('A quick sideways swipe asks for the neighbour column', () => {
	const leftQuick = { dx: -80, dy: 6, ms: 220 };
	const rightQuick = { dx: 80, dy: -10, ms: 300 };
	const leftAtLimits = { dx: -56, dy: 0, ms: 700 };
	const rightExactRatio = { dx: 120, dy: 60, ms: 100 };
	expect(swipeDirection(leftQuick)).toBe('next');
	expect(swipeDirection(rightQuick)).toBe('previous');
	expect(swipeDirection(leftAtLimits)).toBe('next');
	expect(swipeDirection(rightExactRatio)).toBe('previous');
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'swipeDirection',
			state: 'a-quick-sideways-swipe-asks-for-the-neighbour-column',
			evidence: 'examples-cases',
			file: 'a-quick-sideways-swipe-asks-for-the-neighbour-column.json'
		},
		[
			{ name: 'A left swipe asks for the next column', input: leftQuick, output: 'next' },
			{ name: 'A right swipe asks for the previous column', input: rightQuick, output: 'previous' },
			{
				name: 'Exactly the minimum distance and maximum duration still count',
				input: leftAtLimits,
				output: 'next'
			},
			{
				name: 'Sideways travel of exactly twice the vertical travel still counts',
				input: rightExactRatio,
				output: 'previous'
			}
		]
	);
});

test('Short, slow or mostly vertical moves are not swipes', () => {
	const cases = [
		{ name: 'Travel below the minimum distance', input: { dx: -55, dy: 0, ms: 200 } },
		{ name: 'Gesture slower than the maximum duration', input: { dx: -80, dy: 0, ms: 701 } },
		{ name: 'Mostly vertical travel is scrolling', input: { dx: 80, dy: 41, ms: 200 } },
		{ name: 'No travel at all', input: { dx: 0, dy: 0, ms: 200 } },
		{ name: 'Negative duration is not a gesture', input: { dx: -80, dy: 0, ms: -1 } },
		{ name: 'Not-a-number horizontal travel', input: { dx: 'NaN', dy: 0, ms: 200 } },
		{ name: 'Infinite vertical travel', input: { dx: -80, dy: 'Infinity', ms: 200 } }
	];
	const realGestures = [
		{ dx: -55, dy: 0, ms: 200 },
		{ dx: -80, dy: 0, ms: 701 },
		{ dx: 80, dy: 41, ms: 200 },
		{ dx: 0, dy: 0, ms: 200 },
		{ dx: -80, dy: 0, ms: -1 },
		{ dx: Number.NaN, dy: 0, ms: 200 },
		{ dx: -80, dy: Number.POSITIVE_INFINITY, ms: 200 }
	];
	for (const gesture of realGestures) {
		expect(swipeDirection(gesture)).toBeNull();
	}
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'swipeDirection',
			state: 'short-slow-or-mostly-vertical-moves-are-not-swipes',
			evidence: 'examples-cases',
			file: 'short-slow-or-mostly-vertical-moves-are-not-swipes.json'
		},
		cases.map((item) => ({ name: item.name, input: item.input, output: null }))
	);
});

test('Swiping moves one column and stops at either end', () => {
	const columns = ['todo', 'progress', 'blocked', 'done'];
	const leftSwipe = { dx: -80, dy: 6, ms: 220 };
	const rightSwipe = { dx: 80, dy: -10, ms: 300 };
	const tooShort = { dx: -55, dy: 0, ms: 200 };
	const cases = [
		{
			name: 'A left swipe moves to the next column',
			current: 'progress',
			gesture: leftSwipe,
			output: 'blocked'
		},
		{
			name: 'A right swipe moves to the previous column',
			current: 'progress',
			gesture: rightSwipe,
			output: 'todo'
		},
		{
			name: 'A left swipe on the last column stops there',
			current: 'done',
			gesture: leftSwipe,
			output: null
		},
		{
			name: 'A right swipe on the first column stops there',
			current: 'todo',
			gesture: rightSwipe,
			output: null
		},
		{
			name: 'An unknown column has no neighbour',
			current: 'archive',
			gesture: leftSwipe,
			output: null
		},
		{ name: 'A too-short move moves nowhere', current: 'progress', gesture: tooShort, output: null }
	];
	expect(swipeColumn(columns, 'progress', leftSwipe)).toBe('blocked');
	expect(swipeColumn(columns, 'progress', rightSwipe)).toBe('todo');
	expect(swipeColumn(columns, 'done', leftSwipe)).toBeNull();
	expect(swipeColumn(columns, 'todo', rightSwipe)).toBeNull();
	expect(swipeColumn(columns, 'archive', leftSwipe)).toBeNull();
	expect(swipeColumn(columns, 'progress', tooShort)).toBeNull();
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'swipeColumn',
			state: 'swiping-moves-one-column-and-stops-at-either-end',
			evidence: 'examples-cases',
			file: 'swiping-moves-one-column-and-stops-at-either-end.json'
		},
		cases.map((item) => ({
			name: item.name,
			input: { columns, current: item.current, gesture: item.gesture },
			output: item.output
		}))
	);
});
