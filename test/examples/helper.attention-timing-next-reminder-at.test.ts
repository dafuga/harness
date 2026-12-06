import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { nextReminderAt } from '../../src/helpers/attention-timing/nextReminderAt';

const quiet = { tz: 'UTC', start: '22:00', end: '08:00' };

test('Adds the interval with quiet hours disabled', () => {
	const withNull = nextReminderAt(1000, 5000, null);
	const withUndefined = nextReminderAt(1000, 5000, undefined);
	expect([withNull, withUndefined]).toEqual([6000, 6000]);
	recordExampleCases(
		{
			unitId: 'helper.attention-timing-next-reminder-at',
			symbol: 'nextReminderAt',
			state: 'adds-the-interval-with-quiet-hours-disabled',
			evidence: 'examples-cases',
			file: 'adds-the-interval-with-quiet-hours-disabled.json'
		},
		[
			{
				name: 'quiet hours are null',
				input: { lastPingMs: 1000, intervalMs: 5000, quiet: null },
				output: withNull
			},
			{
				name: 'quiet hours are undefined',
				input: { lastPingMs: 1000, intervalMs: 5000 },
				output: withUndefined
			}
		]
	);
});

test('Keeps an instant outside the quiet window', () => {
	const due = Date.parse('2026-01-02T12:00:00Z');
	const output = nextReminderAt(due, 0, quiet);
	expect(output).toBe(due);
	recordExampleCases(
		{
			unitId: 'helper.attention-timing-next-reminder-at',
			symbol: 'nextReminderAt',
			state: 'keeps-an-instant-outside-the-quiet-window',
			evidence: 'examples-cases',
			file: 'keeps-an-instant-outside-the-quiet-window.json'
		},
		[{ name: 'no deferral at noon UTC', input: { lastPingMs: due, intervalMs: 0, quiet }, output }]
	);
});

test('Moves an overnight due instant to morning', () => {
	const overnight = Date.parse('2026-01-02T23:30:00Z');
	const earlyMorning = Date.parse('2026-01-03T07:00:00Z');
	const expected = Date.parse('2026-01-03T08:00:00Z');
	const overnightOutput = nextReminderAt(overnight, 0, quiet);
	const earlyMorningOutput = nextReminderAt(earlyMorning, 0, quiet);
	expect([overnightOutput, earlyMorningOutput]).toEqual([expected, expected]);
	recordExampleCases(
		{
			unitId: 'helper.attention-timing-next-reminder-at',
			symbol: 'nextReminderAt',
			state: 'moves-an-overnight-due-instant-to-morning',
			evidence: 'examples-cases',
			file: 'moves-an-overnight-due-instant-to-morning.json'
		},
		[
			{
				name: 'late evening due time',
				input: { lastPingMs: overnight, intervalMs: 0, quiet },
				output: overnightOutput
			},
			{
				name: 'early morning due time',
				input: { lastPingMs: earlyMorning, intervalMs: 0, quiet },
				output: earlyMorningOutput
			}
		]
	);
});

test('Keeps the exact end of quiet hours', () => {
	const due = Date.parse('2026-01-03T08:00:00Z');
	const output = nextReminderAt(due, 0, quiet);
	expect(output).toBe(due);
	recordExampleCases(
		{
			unitId: 'helper.attention-timing-next-reminder-at',
			symbol: 'nextReminderAt',
			state: 'keeps-the-exact-end-of-quiet-hours',
			evidence: 'examples-cases',
			file: 'keeps-the-exact-end-of-quiet-hours.json'
		},
		[
			{
				name: 'quiet interval end is allowed',
				input: { lastPingMs: due, intervalMs: 0, quiet },
				output
			}
		]
	);
});
