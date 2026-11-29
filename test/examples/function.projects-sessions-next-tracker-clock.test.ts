/**
 * Examples for the durable Tracker hybrid logical clock. The states call the unit directly:
 * nextTrackerClock(node, now, floor) issues a clock after the floor, and
 * trackerClockMilliseconds(value) reads the epoch milliseconds of a stored clock.
 */
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import {
	nextTrackerClock,
	trackerClockMilliseconds
} from '../../src/utils/projects-sessions/nextTrackerClock';

const recorded = {
	unitId: 'function.projects-sessions-next-tracker-clock',
	symbol: 'nextTrackerClock',
	evidence: 'examples-cases'
};
const now = Date.parse('2026-11-21T22:30:00Z');
const floor = '001795300200000-000004-mac-b';
const malformed = ['', 'not-a-clock', '1795300200000-000004-mac-b', '001795300200000-000004-'];

test('Issues a fixed-width clock at the wall time without a floor', () => {
	const issued = nextTrackerClock('mac-a', now, null);
	const early = nextTrackerClock('mac-a', 42, null);
	expect(issued).toBe('001795300200000-000000-mac-a');
	expect(trackerClockMilliseconds(issued)).toBe(now);
	expect(early).toBe('000000000000042-000000-mac-a');
	expect([issued.length, early.length]).toEqual([28, 28]);
	recordExampleCases(
		{
			...recorded,
			state: 'issues-a-fixed-width-clock-at-the-wall-time-without-a-floor',
			file: 'issues-a-fixed-width-clock-at-the-wall-time-without-a-floor.json'
		},
		[
			{
				name: 'wall time without a floor',
				input: { node: 'mac-a', now, floor: null },
				output: issued
			},
			{
				name: 'small wall time, no floor',
				input: { node: 'mac-a', now: 42, floor: null },
				output: early
			}
		]
	);
});

test('Treats an empty or malformed floor as no floor', () => {
	const cases = malformed.map((candidate) => {
		const clock = nextTrackerClock('mac-a', now, candidate);
		expect(clock).toBe('001795300200000-000000-mac-a');
		return {
			name: `malformed floor ${candidate === '' ? 'empty' : candidate}`,
			input: { node: 'mac-a', now, floor: candidate },
			output: clock
		};
	});
	recordExampleCases(
		{
			...recorded,
			state: 'treats-an-empty-or-malformed-floor-as-no-floor',
			file: 'treats-an-empty-or-malformed-floor-as-no-floor.json'
		},
		cases
	);
});

test('Restarts the counter when the wall time passes the floor', () => {
	const later = nextTrackerClock('mac-a', now + 5, floor);
	const next = nextTrackerClock('mac-a', now + 1, floor);
	expect(later).toBe('001795300200005-000000-mac-a');
	expect(next).toBe('001795300200001-000000-mac-a');
	recordExampleCases(
		{
			...recorded,
			state: 'restarts-the-counter-when-the-wall-time-passes-the-floor',
			file: 'restarts-the-counter-when-the-wall-time-passes-the-floor.json'
		},
		[
			{
				name: 'wall time five ms past floor',
				input: { node: 'mac-a', now: now + 5, floor },
				output: later
			},
			{
				name: 'wall time one ms past floor',
				input: { node: 'mac-a', now: now + 1, floor },
				output: next
			}
		]
	);
});

test('Counts up on the floor when the wall time has not passed it', () => {
	const sameMs = nextTrackerClock('mac-a', now, floor);
	const behind = nextTrackerClock('mac-a', now - 2000, floor);
	const first = nextTrackerClock('mac-a', now, null);
	const second = nextTrackerClock('mac-a', now, first);
	const third = nextTrackerClock('mac-a', now, second);
	const issued = [first, second, third];
	expect(sameMs).toBe('001795300200000-000005-mac-a');
	expect(behind).toBe('001795300200000-000005-mac-a');
	expect(issued).toEqual([
		'001795300200000-000000-mac-a',
		'001795300200000-000001-mac-a',
		'001795300200000-000002-mac-a'
	]);
	expect([...issued].sort()).toEqual(issued);
	recordExampleCases(
		{
			...recorded,
			state: 'counts-up-on-the-floor-when-the-wall-time-has-not-passed-it',
			file: 'counts-up-on-the-floor-when-the-wall-time-has-not-passed-it.json'
		},
		[
			{ name: 'same millisecond as floor', input: { node: 'mac-a', now, floor }, output: sameMs },
			{
				name: 'wall time behind floor',
				input: { node: 'mac-a', now: now - 2000, floor },
				output: behind
			},
			{ name: 'first clock in a chain', input: { node: 'mac-a', now, floor: null }, output: first },
			{ name: 'second in chain', input: { node: 'mac-a', now, floor: first }, output: second },
			{ name: 'third in chain', input: { node: 'mac-a', now, floor: second }, output: third }
		]
	);
});

test('Moves to the next millisecond when the counter is full', () => {
	const fullFloor = '001795300200000-999999-mac-b';
	const moved = nextTrackerClock('mac-a', now, fullFloor);
	expect(moved).toBe('001795300200001-000000-mac-a');
	expect(moved > fullFloor).toBe(true);
	recordExampleCases(
		{
			...recorded,
			state: 'moves-to-the-next-millisecond-when-the-counter-is-full',
			file: 'moves-to-the-next-millisecond-when-the-counter-is-full.json'
		},
		[
			{
				name: 'counter 999999 moves to next ms',
				input: { node: 'mac-a', now, floor: fullFloor },
				output: moved
			}
		]
	);
});

test('Reads the milliseconds of a stored clock and zero for a malformed one', () => {
	const stored = trackerClockMilliseconds(floor);
	expect(stored).toBe(1795300200000);
	const malformedCases = malformed.map((value) => {
		const milliseconds = trackerClockMilliseconds(value);
		expect(milliseconds).toBe(0);
		return {
			name: `malformed clock ${value === '' ? 'empty' : value}`,
			input: { value },
			output: milliseconds
		};
	});
	recordExampleCases(
		{
			...recorded,
			symbol: 'trackerClockMilliseconds',
			state: 'reads-the-milliseconds-of-a-stored-clock-and-zero-for-a-malformed-one',
			file: 'reads-the-milliseconds-of-a-stored-clock-and-zero-for-a-malformed-one.json'
		},
		[
			{ name: 'stored clock milliseconds', input: { value: floor }, output: stored },
			...malformedCases
		]
	);
});

test('Leaves the last segment empty for an empty node', () => {
	const clock = nextTrackerClock('', now, null);
	expect(clock).toBe('001795300200000-000000-');
	expect(trackerClockMilliseconds(clock)).toBe(0);
	recordExampleCases(
		{
			...recorded,
			state: 'leaves-the-last-segment-empty-for-an-empty-node',
			file: 'leaves-the-last-segment-empty-for-an-empty-node.json'
		},
		[{ name: 'empty node leaves empty tail', input: { node: '', now, floor: null }, output: clock }]
	);
});
