/**
 * Examples for quietHourBoundary(atMs, quiet). Each state calls the unit with fixed instants and
 * IANA-zone windows, asserts the returned epoch milliseconds as ISO text and records the returned
 * number as the case output. Rejections record the unit's own RangeError message, or only the
 * name for Intl errors.
 */
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import type { QuietHours } from '../../src/helpers/attention-timing/attentionTiming.types';
import { quietHourBoundary } from '../../src/helpers/attention-timing/quietHourBoundary';

const recorded = {
	unitId: 'helper.attention-timing-quiet-hour-boundary',
	symbol: 'quietHourBoundary',
	evidence: 'examples-cases'
};
const night: QuietHours = { tz: 'Europe/Lisbon', start: '22:00', end: '08:00' };
const newYork: QuietHours = { tz: 'America/New_York', start: '22:00', end: '07:30' };
const at = (text: string): number => Date.parse(text);
const iso = (ms: number): string => new Date(ms).toISOString();

function rejection(call: () => unknown): { name: string; message: string } {
	try {
		call();
	} catch (error) {
		if (error instanceof Error) return { name: error.name, message: error.message };
		throw error;
	}
	throw new Error('expected a rejection');
}

function edge(name: string, text: string, quiet: QuietHours | null | undefined, expected: string) {
	const output = quietHourBoundary(at(text), quiet);
	expect(iso(output)).toBe(expected);
	return { name, input: { atMs: at(text), quiet }, output };
}

function edges(rows: [string, string, QuietHours | null | undefined, string][]) {
	return rows.map(([name, text, quiet, expected]) => edge(name, text, quiet, expected));
}

function reject(
	name: string,
	text: string,
	quiet: QuietHours,
	error: { name: string; message?: string }
) {
	const actual = rejection(() => quietHourBoundary(at(text), quiet));
	expect(actual.name).toBe(error.name);
	if (error.message !== undefined) expect(actual.message).toBe(error.message);
	return { name, input: { atMs: at(text), quiet }, error };
}

test('Returns the instant unchanged outside quiet hours', () => {
	const cases = edges([
		['milliseconds kept', '2026-11-22T12:00:00.123Z', night, '2026-11-22T12:00:00.123Z'],
		['end is not quiet', '2026-11-23T08:00:00Z', night, '2026-11-23T08:00:00.000Z'],
		['no window (null)', '2026-11-22T23:00:00Z', null, '2026-11-22T23:00:00.000Z'],
		['no window (undefined)', '2026-11-22T23:00:00Z', undefined, '2026-11-22T23:00:00.000Z'],
		[
			'start equals end',
			'2026-11-22T23:00:00Z',
			{ tz: 'UTC', start: '22:00', end: '22:00' },
			'2026-11-22T23:00:00.000Z'
		]
	]);
	recordExampleCases(
		{
			...recorded,
			state: 'returns-the-instant-unchanged-outside-quiet-hours',
			file: 'returns-the-instant-unchanged-outside-quiet-hours.json'
		},
		cases
	);
});

test('Moves a quiet instant to the end of the window', () => {
	const cases = edges([
		['window start', '2026-11-22T22:00:00Z', night, '2026-11-23T08:00:00.000Z'],
		['late evening', '2026-11-22T23:00:00Z', night, '2026-11-23T08:00:00.000Z'],
		['early morning', '2026-11-23T03:00:00Z', night, '2026-11-23T08:00:00.000Z'],
		['thirty seconds before end', '2026-11-23T07:59:30Z', night, '2026-11-23T08:00:00.000Z'],
		[
			'same-day window',
			'2026-11-22T12:45:00Z',
			{ tz: 'UTC', start: '12:00', end: '13:30' },
			'2026-11-22T13:30:00.000Z'
		]
	]);
	recordExampleCases(
		{
			...recorded,
			state: 'moves-a-quiet-instant-to-the-end-of-the-window',
			file: 'moves-a-quiet-instant-to-the-end-of-the-window.json'
		},
		cases
	);
});

test('Reads the end in the window time zone', () => {
	const cases = edges([
		['Lisbon summer evening', '2026-07-01T22:00:00Z', night, '2026-07-02T07:00:00.000Z'],
		['Lisbon summer morning', '2026-07-01T05:00:00Z', night, '2026-07-01T07:00:00.000Z'],
		['New York 23:00 local', '2026-11-23T04:00:00Z', newYork, '2026-11-23T12:30:00.000Z'],
		['New York 01:00 local', '2026-11-23T06:00:00Z', newYork, '2026-11-23T12:30:00.000Z']
	]);
	recordExampleCases(
		{
			...recorded,
			state: 'reads-the-end-in-the-window-time-zone',
			file: 'reads-the-end-in-the-window-time-zone.json'
		},
		cases
	);
});

test('Rolls the end over a month or year end', () => {
	const cases = edges([
		['last day of November', '2026-11-30T23:00:00Z', night, '2026-12-01T08:00:00.000Z'],
		['last day of the year', '2026-12-31T23:00:00Z', night, '2027-01-01T08:00:00.000Z']
	]);
	recordExampleCases(
		{
			...recorded,
			state: 'rolls-the-end-over-a-month-or-year-end',
			file: 'rolls-the-end-over-a-month-or-year-end.json'
		},
		cases
	);
});

test('Uses the new offset after a daylight saving change', () => {
	const cases = edges([
		['Lisbon into summer time', '2026-03-28T23:00:00Z', night, '2026-03-29T07:00:00.000Z'],
		['Lisbon back to winter', '2026-10-24T22:00:00Z', night, '2026-10-25T08:00:00.000Z'],
		['New York into daylight', '2026-03-08T04:00:00Z', newYork, '2026-03-08T11:30:00.000Z'],
		['New York back to standard', '2026-11-01T04:00:00Z', newYork, '2026-11-01T12:30:00.000Z']
	]);
	recordExampleCases(
		{
			...recorded,
			state: 'uses-the-new-offset-after-a-daylight-saving-change',
			file: 'uses-the-new-offset-after-a-daylight-saving-change.json'
		},
		cases
	);
});

test('Current behaviour: an end inside a skipped hour is still quiet', () => {
	const skipped: QuietHours = { tz: 'America/New_York', start: '00:00', end: '02:30' };
	const cases = edges([
		['end in skipped 02:00 hour', '2026-03-08T06:00:00Z', skipped, '2026-03-08T06:30:00.000Z']
	]);
	recordExampleCases(
		{
			...recorded,
			state: 'current-behaviour-an-end-inside-a-skipped-hour-is-still-quiet',
			file: 'current-behaviour-an-end-inside-a-skipped-hour-is-still-quiet.json'
		},
		cases
	);
});

test('Throws for an unreadable time or zone', () => {
	const instant = '2026-11-22T12:00:00Z';
	const cases = [
		reject(
			'unreadable end time, not quiet',
			instant,
			{ tz: 'UTC', start: '22:00', end: 'x' },
			{
				name: 'RangeError',
				message: 'bad time "x", expected HH:MM'
			}
		),
		reject(
			'unknown time zone',
			instant,
			{ tz: 'Mars/Base', start: '22:00', end: '08:00' },
			{ name: 'RangeError' }
		)
	];
	recordExampleCases(
		{
			...recorded,
			state: 'throws-for-an-unreadable-time-or-zone',
			file: 'throws-for-an-unreadable-time-or-zone.json'
		},
		cases
	);
});
