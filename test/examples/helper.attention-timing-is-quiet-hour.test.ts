/**
 * Examples for isQuietHour(atMs, quiet). Each state calls the unit with fixed epoch instants and
 * fixed IANA zones, asserts the boolean (or RangeError) it returns, and records every case once.
 */
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import { isQuietHour } from '../../src/helpers/attention-timing/isQuietHour';
import type { QuietHours } from '../../src/helpers/attention-timing/attentionTiming.types';

const recorded = {
	unitId: 'helper.attention-timing-is-quiet-hour',
	symbol: 'isQuietHour',
	evidence: 'examples-cases'
};
const night: QuietHours = { tz: 'Europe/Lisbon', start: '22:00', end: '08:00' };
const lunch: QuietHours = { tz: 'America/New_York', start: '12:00', end: '13:30' };
const utcLate: QuietHours = { tz: 'UTC', start: '22:00', end: '06:00' };
const tokyo: QuietHours = { tz: 'Asia/Tokyo', start: '22:00', end: '07:00' };
const utcEarly: QuietHours = { tz: 'UTC', start: '00:00', end: '06:00' };
const utcShort: QuietHours = { tz: 'UTC', start: '7:00', end: '9:00' };
const emptyLisbon: QuietHours = { tz: 'Europe/Lisbon', start: '22:00', end: '22:00' };
const emptyMars: QuietHours = { tz: 'Mars/Base', start: '22:00', end: '22:00' };
const over: QuietHours = { tz: 'UTC', start: '22:00', end: '25:00' };
const oddStart: QuietHours = { tz: 'UTC', start: '07:75', end: '09:00' };
const at = (iso: string): number => Date.parse(iso);
const iso = (ms: number): string => new Date(ms).toISOString();

function rejection(call: () => unknown): { name: string; message: string } {
	let caught: Error | undefined;
	try {
		call();
	} catch (error) {
		caught = error as Error;
	}
	if (caught === undefined) throw new Error('expected a rejection');
	return { name: caught.name, message: caught.message };
}

// Recorded case whose output is the boolean the unit returned for this instant.
function check(
	label: string,
	when: string,
	quiet: QuietHours | null | undefined,
	expected: boolean
) {
	const atMs = at(when);
	const output = isQuietHour(atMs, quiet);
	expect(output).toBe(expected);
	return { name: `${label} at ${iso(atMs)}`, input: { atMs, quiet }, output };
}

// Recorded case whose error is the unit's RangeError (name and message), or only the name when
// message is omitted (Intl errors differ between runtimes).
function refusal(label: string, quiet: QuietHours, message?: string) {
	const atMs = at('2026-11-22T23:00:00Z');
	const thrown = rejection(() => isQuietHour(atMs, quiet));
	expect(thrown.name).toBe('RangeError');
	if (message === undefined) {
		return { name: label, input: { atMs, quiet }, error: { name: thrown.name } };
	}
	expect(thrown.message).toBe(message);
	return { name: label, input: { atMs, quiet }, error: thrown };
}

test('Is quiet inside a window that crosses midnight', () => {
	recordExampleCases(
		{
			...recorded,
			state: 'is-quiet-inside-a-window-that-crosses-midnight',
			file: 'is-quiet-inside-a-window-that-crosses-midnight.json'
		},
		[
			check('window start', '2026-11-22T22:00:00Z', night, true),
			check('after midnight', '2026-11-23T03:00:00Z', night, true),
			check('last second', '2026-11-23T07:59:59Z', night, true)
		]
	);
});

test('Is not quiet outside the window or at its end', () => {
	recordExampleCases(
		{
			...recorded,
			state: 'is-not-quiet-outside-the-window-or-at-its-end',
			file: 'is-not-quiet-outside-the-window-or-at-its-end.json'
		},
		[
			check('before start', '2026-11-22T21:59:00Z', night, false),
			check('at the end', '2026-11-23T08:00:00Z', night, false),
			check('midday', '2026-11-23T12:00:00Z', night, false),
			check('seconds ignored', '2026-11-22T21:59:59.999Z', utcLate, false)
		]
	);
});

test('Reads the wall clock in the window time zone', () => {
	recordExampleCases(
		{
			...recorded,
			state: 'reads-the-wall-clock-in-the-window-time-zone',
			file: 'reads-the-wall-clock-in-the-window-time-zone.json'
		},
		[
			check('summer 22:30 local', '2026-07-01T21:30:00Z', night, true),
			check('summer 07:59 local', '2026-07-01T06:59:00Z', night, true),
			check('summer 08:30 local', '2026-07-01T07:30:00Z', night, false),
			check('tokyo 23:00 local', '2026-11-22T14:00:00Z', tokyo, true),
			check('tokyo 21:00 local', '2026-11-22T12:00:00Z', tokyo, false)
		]
	);
});

test('Handles a window within one day', () => {
	recordExampleCases(
		{
			...recorded,
			state: 'handles-a-window-within-one-day',
			file: 'handles-a-window-within-one-day.json'
		},
		[
			check('before lunch', '2026-11-22T16:59:00Z', lunch, false),
			check('lunch start', '2026-11-22T17:00:00Z', lunch, true),
			check('lunch last second', '2026-11-22T18:29:59Z', lunch, true),
			check('lunch end', '2026-11-22T18:30:00Z', lunch, false),
			check('utc from midnight', '2026-11-22T00:00:00Z', utcEarly, true),
			check('short hour digits', '2026-11-22T07:30:00Z', utcShort, true)
		]
	);
});

test('Is never quiet without a window or with an empty one', () => {
	recordExampleCases(
		{
			...recorded,
			state: 'is-never-quiet-without-a-window-or-with-an-empty-one',
			file: 'is-never-quiet-without-a-window-or-with-an-empty-one.json'
		},
		[
			check('null window', '2026-11-22T23:00:00Z', null, false),
			check('undefined window', '2026-11-22T23:00:00Z', undefined, false),
			check('empty window', '2026-11-22T22:00:00Z', emptyLisbon, false),
			check('empty unknown zone', '2026-11-22T22:00:00Z', emptyMars, false)
		]
	);
});

test('Throws for an unreadable time or time zone', () => {
	recordExampleCases(
		{
			...recorded,
			state: 'throws-for-an-unreadable-time-or-time-zone',
			file: 'throws-for-an-unreadable-time-or-time-zone.json'
		},
		[
			refusal(
				'start 10pm',
				{ tz: 'UTC', start: '10pm', end: '08:00' },
				'bad time "10pm", expected HH:MM'
			),
			refusal('end 8', { tz: 'UTC', start: '22:00', end: '8' }, 'bad time "8", expected HH:MM'),
			refusal(
				'leading space',
				{ tz: 'UTC', start: ' 22:00', end: '08:00' },
				'bad time " 22:00", expected HH:MM'
			),
			refusal('unknown zone', { tz: 'Mars/Base', start: '22:00', end: '08:00' })
		]
	);
});

test('Current behaviour: accepts clock times out of range', () => {
	recordExampleCases(
		{
			...recorded,
			state: 'current-behaviour-accepts-clock-times-out-of-range',
			file: 'current-behaviour-accepts-clock-times-out-of-range.json'
		},
		[
			check('25:00 end, late evening', '2026-11-22T23:00:00Z', over, true),
			check('25:00 end, early morning', '2026-11-22T07:30:00Z', over, false),
			check('07:75 start, before 08:15', '2026-11-22T08:10:00Z', oddStart, false),
			check('07:75 start, 08:15', '2026-11-22T08:15:00Z', oddStart, true)
		]
	);
});
