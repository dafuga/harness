/** Examples for nextReminderSlotAt(atMs, times, tz): fixed instants, IANA zones, ISO asserts. */
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import { nextReminderSlotAt } from '../../src/helpers/attention-timing/nextReminderSlotAt';

const recorded = {
	unitId: 'helper.attention-timing-next-reminder-slot-at',
	symbol: 'nextReminderSlotAt',
	evidence: 'examples-cases'
};
const at = (text: string): number => Date.parse(text);
const iso = (ms: number): string => new Date(ms).toISOString();
const times = ['09:00', '13:00', '18:00'];
const lisbon = 'Europe/Lisbon';
const newYork = 'America/New_York';
const noon = '2026-11-22T10:00:00Z';

function rejection(call: () => unknown): { name: string; message: string } {
	try {
		call();
	} catch (error) {
		if (error instanceof Error) return { name: error.name, message: error.message };
	}
	throw new Error('expected a rejection');
}

function slotCase(name: string, text: string, slots: readonly string[], tz: string) {
	const atMs = at(text);
	return { name, input: { atMs, times: slots, tz }, output: nextReminderSlotAt(atMs, slots, tz) };
}

/** Intl errors keep only their name: their messages differ between Bun and Node. */
function failCase(name: string, slots: readonly string[], tz: string, intl = false) {
	const atMs = at(noon);
	const caught = rejection(() => nextReminderSlotAt(atMs, slots, tz));
	return { name, input: { atMs, times: slots, tz }, error: intl ? { name: caught.name } : caught };
}

const outputs = (cases: { output: number }[]): string[] => cases.map((c) => iso(c.output));

test('Picks the next slot later the same day', () => {
	const cases = [
		slotCase('08:00 is before the 09:00 slot', '2026-11-22T08:00:00Z', times, lisbon),
		slotCase('08:59:59.999 is still before 09:00', '2026-11-22T08:59:59.999Z', times, lisbon),
		slotCase('10:00 picks the 13:00 slot', '2026-11-22T10:00:00Z', times, lisbon)
	];
	expect(outputs(cases)).toEqual([
		'2026-11-22T09:00:00.000Z',
		'2026-11-22T09:00:00.000Z',
		'2026-11-22T13:00:00.000Z'
	]);
	recordExampleCases(
		{
			...recorded,
			state: 'picks-the-next-slot-later-the-same-day',
			file: 'picks-the-next-slot-later-the-same-day.json'
		},
		cases
	);
});
test('Skips a slot equal to the instant', () => {
	const cases = [
		slotCase('09:00 instant skips the 09:00 slot', '2026-11-22T09:00:00Z', times, lisbon),
		slotCase('midnight instant skips the 00:00 slot', '2026-11-22T00:00:00Z', ['00:00'], 'UTC')
	];
	expect(outputs(cases)).toEqual(['2026-11-22T13:00:00.000Z', '2026-11-23T00:00:00.000Z']);
	recordExampleCases(
		{
			...recorded,
			state: 'skips-a-slot-equal-to-the-instant',
			file: 'skips-a-slot-equal-to-the-instant.json'
		},
		cases
	);
});
test('Rolls over to the first slot of the next day', () => {
	const cases = [
		slotCase('19:00 on the 22nd rolls to the 23rd', '2026-11-22T19:00:00Z', times, lisbon),
		slotCase('19:00 on the 30th rolls into December', '2026-11-30T19:00:00Z', times, lisbon),
		slotCase('19:00 on New Year Eve rolls into 2027', '2026-12-31T19:00:00Z', times, lisbon)
	];
	expect(outputs(cases)).toEqual([
		'2026-11-23T09:00:00.000Z',
		'2026-12-01T09:00:00.000Z',
		'2027-01-01T09:00:00.000Z'
	]);
	recordExampleCases(
		{
			...recorded,
			state: 'rolls-over-to-the-first-slot-of-the-next-day',
			file: 'rolls-over-to-the-first-slot-of-the-next-day.json'
		},
		cases
	);
});
test('Sorts and deduplicates the slots', () => {
	const cases = [
		slotCase(
			'unsorted duplicates pick 13:00',
			'2026-11-22T10:00:00Z',
			['18:00', '13:00', '09:00', '13:00'],
			lisbon
		),
		slotCase(
			'single-digit hour 9:00 sorts first',
			'2026-11-22T19:00:00Z',
			['18:00', '9:00', '13:00'],
			lisbon
		)
	];
	expect(outputs(cases)).toEqual(['2026-11-22T13:00:00.000Z', '2026-11-23T09:00:00.000Z']);
	recordExampleCases(
		{
			...recorded,
			state: 'sorts-and-deduplicates-the-slots',
			file: 'sorts-and-deduplicates-the-slots.json'
		},
		cases
	);
});
test('Reads the slots in the given time zone', () => {
	const cases = [
		slotCase('New York 07:00 local picks 09:00 local', '2026-11-22T12:00:00Z', times, newYork),
		slotCase('New York 21:00 local rolls to tomorrow', '2026-11-23T02:00:00Z', times, newYork),
		slotCase('Tokyo 21:00 local rolls to tomorrow', '2026-11-22T12:00:00Z', times, 'Asia/Tokyo'),
		slotCase('Lisbon summer time picks 09:00 local', '2026-07-01T07:00:00Z', times, lisbon)
	];
	expect(outputs(cases)).toEqual([
		'2026-11-22T14:00:00.000Z',
		'2026-11-23T14:00:00.000Z',
		'2026-11-23T00:00:00.000Z',
		'2026-07-01T08:00:00.000Z'
	]);
	recordExampleCases(
		{
			...recorded,
			state: 'reads-the-slots-in-the-given-time-zone',
			file: 'reads-the-slots-in-the-given-time-zone.json'
		},
		cases
	);
});
test('Follows daylight saving changes', () => {
	const cases = [
		slotCase('Lisbon clocks change overnight', '2026-03-28T19:00:00Z', times, lisbon),
		slotCase('skipped 02:30 lands an hour early', '2026-03-08T05:00:00Z', ['02:30'], newYork),
		slotCase('after the early slot, next day', '2026-03-08T06:31:00Z', ['02:30'], newYork)
	];
	expect(outputs(cases)).toEqual([
		'2026-03-29T08:00:00.000Z',
		'2026-03-08T06:30:00.000Z',
		'2026-03-09T06:30:00.000Z'
	]);
	recordExampleCases(
		{
			...recorded,
			state: 'follows-daylight-saving-changes',
			file: 'follows-daylight-saving-changes.json'
		},
		cases
	);
});
test('Throws for no slots or an unreadable slot or zone', () => {
	const cases = [
		failCase('no slot times', [], 'UTC'),
		failCase('"9am" is not HH:MM', ['9am'], 'UTC'),
		failCase('unknown zone Mars/Base', ['09:00'], 'Mars/Base', true)
	];
	expect(cases.map((c) => c.error)).toEqual([
		{ name: 'RangeError', message: 'reminderTimes is empty' },
		{ name: 'RangeError', message: 'bad time "9am", expected HH:MM' },
		{ name: 'RangeError' }
	]);
	recordExampleCases(
		{
			...recorded,
			state: 'throws-for-no-slots-or-an-unreadable-slot-or-zone',
			file: 'throws-for-no-slots-or-an-unreadable-slot-or-zone.json'
		},
		cases
	);
});
test('Current behaviour: lets slot hours past 23 overflow', () => {
	const cases = [
		slotCase('24:00 is midnight of the next day', noon, ['24:00'], 'UTC'),
		slotCase('99:00 overflows four days ahead', noon, ['99:00'], 'UTC')
	];
	expect(outputs(cases)).toEqual(['2026-11-23T00:00:00.000Z', '2026-11-26T03:00:00.000Z']);
	recordExampleCases(
		{
			...recorded,
			state: 'current-behaviour-lets-slot-hours-past-23-overflow',
			file: 'current-behaviour-lets-slot-hours-past-23-overflow.json'
		},
		cases
	);
});
