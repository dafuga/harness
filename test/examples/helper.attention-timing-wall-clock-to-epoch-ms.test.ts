/**
 * Examples for wallClockToEpochMs. Each state calls the unit with fixed wall-clock fields and
 * IANA zones, asserts the returned epoch milliseconds as ISO text, and records the returned
 * number. Rejected calls record only the error name, because Intl messages differ by runtime.
 */
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import type { WallTime } from '../../src/helpers/attention-timing/attentionTiming.types';
import { wallClockToEpochMs } from '../../src/helpers/attention-timing/wallClockToEpochMs';

const recorded = {
	unitId: 'helper.attention-timing-wall-clock-to-epoch-ms',
	symbol: 'wallClockToEpochMs',
	evidence: 'examples-cases'
};

const wall = (...fields: number[]): WallTime => {
	const [year, month, day, hour, minute] = fields;
	return { year, month, day, hour, minute };
};
const iso = (ms: number): string => new Date(ms).toISOString();
const nine = wall(2026, 11, 22, 9, 0);

function rejection(call: () => unknown): { name: string; message: string } {
	try {
		call();
	} catch (error) {
		const failure = error as Error;
		return { name: failure.name, message: failure.message };
	}
	throw new Error('expected a rejection');
}

function check(name: string, w: WallTime, tz: string, expected: string) {
	const output = wallClockToEpochMs(w, tz);
	expect(iso(output)).toBe(expected);
	return { name, input: { wall: w, tz }, output };
}

function rejected(name: string, input: { wall: unknown; tz: string }, call: () => unknown) {
	const failure = rejection(call);
	expect(failure.name).toBe('RangeError');
	return { name, input, error: { name: failure.name } };
}

test('Converts a wall time in zones with whole and partial hour offsets', () => {
	const cases = [
		check('UTC', nine, 'UTC', '2026-11-22T09:00:00.000Z'),
		check('Europe/Lisbon', nine, 'Europe/Lisbon', '2026-11-22T09:00:00.000Z'),
		check('America/New_York', nine, 'America/New_York', '2026-11-22T14:00:00.000Z'),
		check('Asia/Tokyo', nine, 'Asia/Tokyo', '2026-11-22T00:00:00.000Z'),
		check('Asia/Kolkata', nine, 'Asia/Kolkata', '2026-11-22T03:30:00.000Z'),
		check('Pacific/Chatham', nine, 'Pacific/Chatham', '2026-11-21T19:15:00.000Z')
	];
	recordExampleCases(
		{
			...recorded,
			state: 'converts-a-wall-time-in-zones-with-whole-and-partial-hour-offsets',
			file: 'converts-a-wall-time-in-zones-with-whole-and-partial-hour-offsets.json'
		},
		cases
	);
});

test('Uses the offset in force on that date', () => {
	const cases = [
		check(
			'Lisbon summer time',
			wall(2026, 7, 1, 9, 0),
			'Europe/Lisbon',
			'2026-07-01T08:00:00.000Z'
		),
		check('Sao Paulo, no daylight time', nine, 'America/Sao_Paulo', '2026-11-22T12:00:00.000Z'),
		check(
			'Lisbon midnight before spring change',
			wall(2026, 3, 29, 0, 0),
			'Europe/Lisbon',
			'2026-03-29T00:00:00.000Z'
		)
	];
	recordExampleCases(
		{
			...recorded,
			state: 'uses-the-offset-in-force-on-that-date',
			file: 'uses-the-offset-in-force-on-that-date.json'
		},
		cases
	);
});

test('Lets days, months, hours and minutes overflow', () => {
	const cases = [
		check(
			'day 31 of November',
			wall(2026, 11, 31, 8, 0),
			'Europe/Lisbon',
			'2026-12-01T08:00:00.000Z'
		),
		check(
			'day 32 of December',
			wall(2026, 12, 32, 8, 0),
			'Europe/Lisbon',
			'2027-01-01T08:00:00.000Z'
		),
		check('month 13 of 2026', wall(2026, 13, 1, 0, 0), 'UTC', '2027-01-01T00:00:00.000Z'),
		check('hour 24', wall(2026, 11, 22, 24, 0), 'UTC', '2026-11-23T00:00:00.000Z'),
		check('minute 90', wall(2026, 11, 22, 9, 90), 'UTC', '2026-11-22T10:30:00.000Z')
	];
	recordExampleCases(
		{
			...recorded,
			state: 'lets-days-months-hours-and-minutes-overflow',
			file: 'lets-days-months-hours-and-minutes-overflow.json'
		},
		cases
	);
});

test('Picks one instant for a repeated fall-back time', () => {
	const cases = [
		check(
			'New York first 01:30',
			wall(2026, 11, 1, 1, 30),
			'America/New_York',
			'2026-11-01T05:30:00.000Z'
		),
		check(
			'Lisbon second 01:30',
			wall(2026, 10, 25, 1, 30),
			'Europe/Lisbon',
			'2026-10-25T01:30:00.000Z'
		)
	];
	recordExampleCases(
		{
			...recorded,
			state: 'picks-one-instant-for-a-repeated-fall-back-time',
			file: 'picks-one-instant-for-a-repeated-fall-back-time.json'
		},
		cases
	);
});

test('Current behaviour: moves a skipped spring-forward time by an hour', () => {
	const cases = [
		check(
			'New York 02:30 reads 01:30 local',
			wall(2026, 3, 8, 2, 30),
			'America/New_York',
			'2026-03-08T06:30:00.000Z'
		),
		check('New York 02:00', wall(2026, 3, 8, 2, 0), 'America/New_York', '2026-03-08T06:00:00.000Z'),
		check(
			'New York 03:00 after gap',
			wall(2026, 3, 8, 3, 0),
			'America/New_York',
			'2026-03-08T07:00:00.000Z'
		),
		check(
			'Lisbon 02:30 reads an hour late',
			wall(2026, 3, 29, 1, 30),
			'Europe/Lisbon',
			'2026-03-29T01:30:00.000Z'
		)
	];
	recordExampleCases(
		{
			...recorded,
			state: 'current-behaviour-moves-a-skipped-spring-forward-time-by-an-hour',
			file: 'current-behaviour-moves-a-skipped-spring-forward-time-by-an-hour.json'
		},
		cases
	);
});

test('Throws for an unknown time zone or a field that is not a number', () => {
	const cases = [
		rejected('unknown time zone', { wall: nine, tz: 'Mars/Base' }, () =>
			wallClockToEpochMs(nine, 'Mars/Base')
		),
		rejected('year is NaN', { wall: { ...nine, year: 'NaN' }, tz: 'UTC' }, () =>
			wallClockToEpochMs(wall(NaN, 11, 22, 9, 0), 'UTC')
		)
	];
	recordExampleCases(
		{
			...recorded,
			state: 'throws-for-an-unknown-time-zone-or-a-field-that-is-not-a-number',
			file: 'throws-for-an-unknown-time-zone-or-a-field-that-is-not-a-number.json'
		},
		cases
	);
});
