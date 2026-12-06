/**
 * Examples for zonedWallClock(atMs, tz): fixed epoch instants and IANA zones, asserted and recorded.
 * Intl's RangeErrors are recorded by name only.
 */
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import type { WallClock } from '../../src/helpers/attention-timing/attentionTiming.types';
import { zonedWallClock } from '../../src/helpers/attention-timing/zonedWallClock';

const recorded = {
	unitId: 'helper.attention-timing-zoned-wall-clock',
	symbol: 'zonedWallClock',
	evidence: 'examples-cases'
};

const at = (iso: string): number => Date.parse(iso);

const clock = ([year, month, day, hour, minute, second = 0]: number[]): WallClock => ({
	year,
	month,
	day,
	hour,
	minute,
	second
});

function zoneCase(name: string, iso: string, tz: string, expected: WallClock) {
	const atMs = at(iso);
	const output = zonedWallClock(atMs, tz);
	expect(output).toEqual(expected);
	return { name, input: { atMs, tz }, output };
}

function rejection(call: () => unknown): { name: string; message: string } {
	try {
		call();
	} catch (error) {
		const failure = error as Error;
		return { name: failure.name, message: failure.message };
	}
	throw new Error('expected a rejection');
}

test('Reads the wall clock in UTC and Lisbon', () => {
	const cases = [
		zoneCase(
			'Lisbon in November (UTC+0)',
			'2026-11-22T02:30:45Z',
			'Europe/Lisbon',
			clock([2026, 11, 22, 2, 30, 45])
		),
		zoneCase('UTC epoch', '1970-01-01T00:00:00Z', 'UTC', clock([1970, 1, 1, 0, 0])),
		zoneCase('UTC midnight is hour 0', '2026-03-01T00:00:00Z', 'UTC', clock([2026, 3, 1, 0, 0]))
	];
	recordExampleCases(
		{
			...recorded,
			state: 'reads-the-wall-clock-in-utc-and-lisbon',
			file: 'reads-the-wall-clock-in-utc-and-lisbon.json'
		},
		cases
	);
});

test('Moves the date across zones', () => {
	const cases = [
		zoneCase(
			'New York crosses back to the previous day',
			'2026-11-22T02:30:45Z',
			'America/New_York',
			clock([2026, 11, 21, 21, 30, 45])
		),
		zoneCase(
			'Tokyo crosses into the new year',
			'2026-12-31T15:00:00Z',
			'Asia/Tokyo',
			clock([2027, 1, 1, 0, 0])
		),
		zoneCase(
			'Lisbon summer time moves to the next day',
			'2026-07-01T23:15:00Z',
			'Europe/Lisbon',
			clock([2026, 7, 2, 0, 15])
		)
	];
	recordExampleCases(
		{ ...recorded, state: 'moves-the-date-across-zones', file: 'moves-the-date-across-zones.json' },
		cases
	);
});

test('Reads zones with partial-hour offsets', () => {
	const cases = [
		zoneCase(
			'Kolkata is UTC+5:30',
			'2026-11-22T00:00:00Z',
			'Asia/Kolkata',
			clock([2026, 11, 22, 5, 30])
		),
		zoneCase(
			'Chatham is UTC+13:45 in November',
			'2026-11-22T00:00:00Z',
			'Pacific/Chatham',
			clock([2026, 11, 22, 13, 45])
		)
	];
	recordExampleCases(
		{
			...recorded,
			state: 'reads-zones-with-partial-hour-offsets',
			file: 'reads-zones-with-partial-hour-offsets.json'
		},
		cases
	);
});

test('Follows daylight saving changes', () => {
	const newYork = 'America/New_York';
	const cases = [
		zoneCase(
			'Last minute before spring forward',
			'2026-03-08T06:59:00Z',
			newYork,
			clock([2026, 3, 8, 1, 59])
		),
		zoneCase(
			'Skipped 02:xx on spring forward',
			'2026-03-08T07:00:00Z',
			newYork,
			clock([2026, 3, 8, 3, 0])
		),
		zoneCase(
			'Repeated hour, first pass',
			'2026-11-01T05:30:00Z',
			newYork,
			clock([2026, 11, 1, 1, 30])
		),
		zoneCase(
			'Repeated hour, second pass',
			'2026-11-01T06:30:00Z',
			newYork,
			clock([2026, 11, 1, 1, 30])
		)
	];
	recordExampleCases(
		{
			...recorded,
			state: 'follows-daylight-saving-changes',
			file: 'follows-daylight-saving-changes.json'
		},
		cases
	);
});

test('Drops milliseconds and keeps leap days', () => {
	const cases = [
		zoneCase(
			'Milliseconds are dropped, not rounded',
			'2026-11-22T10:20:30.999Z',
			'UTC',
			clock([2026, 11, 22, 10, 20, 30])
		),
		zoneCase('Leap day 2028', '2028-02-29T12:00:00Z', 'UTC', clock([2028, 2, 29, 12, 0]))
	];
	recordExampleCases(
		{
			...recorded,
			state: 'drops-milliseconds-and-keeps-leap-days',
			file: 'drops-milliseconds-and-keeps-leap-days.json'
		},
		cases
	);
});

test('Throws for an unknown zone or an invalid instant', () => {
	const instant = at('2026-11-22T00:00:00Z');
	const unknownZone = rejection(() => zonedWallClock(instant, 'Mars/Base'));
	const invalidInstant = rejection(() => zonedWallClock(NaN, 'UTC'));
	expect([unknownZone.name, invalidInstant.name]).toEqual(['RangeError', 'RangeError']);
	recordExampleCases(
		{
			...recorded,
			state: 'throws-for-an-unknown-zone-or-an-invalid-instant',
			file: 'throws-for-an-unknown-zone-or-an-invalid-instant.json'
		},
		[
			{
				name: 'Unknown IANA zone',
				input: { atMs: instant, tz: 'Mars/Base' },
				error: { name: unknownZone.name }
			},
			{
				name: 'Non-finite instant',
				input: { atMs: 'NaN', tz: 'UTC' },
				error: { name: invalidInstant.name }
			}
		]
	);
});
