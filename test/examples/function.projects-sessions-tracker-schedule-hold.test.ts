import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	describeTrackerScheduleHold,
	manualIntakeReason,
	trackerScheduleHold
} from '../../src/utils/projects-sessions/trackerScheduleHold';
import { nextTrackerClock } from '../../src/utils/projects-sessions/nextTrackerClock';

test('Honors a permanent opt-out', () => {
	const absentOff = {
		schedule_never: '1',
		clocks: '{invalid',
		created_at: null,
		updated_at: null,
		schedule_off: null
	};
	const withOff = { ...absentOff, schedule_off: '1' };
	const permanent = trackerScheduleHold(absentOff, Number.NaN);
	const permanentWithOff = trackerScheduleHold(withOff, 0);
	const noSwitch = trackerScheduleHold({ ...absentOff, schedule_never: null }, 0);
	expect(permanent).toEqual({ reason: 'Never auto-launch', until: null });
	expect(permanentWithOff).toEqual({ reason: 'Never auto-launch', until: null });
	expect(noSwitch).toBeNull();
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-schedule-hold',
			symbol: 'trackerScheduleHold',
			state: 'honors-a-permanent-opt-out',
			evidence: 'examples-cases',
			file: 'honors-a-permanent-opt-out.json'
		},
		[
			{
				name: 'permanent opt-out without off switch and invalid clock',
				input: { row: absentOff, now: Number.NaN },
				output: permanent
			},
			{
				name: 'permanent opt-out with off switch',
				input: { row: withOff, now: 0 },
				output: permanentWithOff
			},
			{
				name: 'neither switch is enabled',
				input: { row: { ...absentOff, schedule_never: null }, now: 0 },
				output: noSwitch
			}
		]
	);
});

test('Keeps explicit external-intake holds open-ended', () => {
	const row = {
		schedule_off: '1',
		clocks: '{}',
		created_at: '2025-01-01T00:00:00.000Z',
		updated_at: null,
		legacy_adapter_manual: 1
	};
	const hold = trackerScheduleHold(row, Date.parse('2025-01-01T12:00:00.000Z'));
	expect(hold).toEqual({ reason: manualIntakeReason, until: null });
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-schedule-hold',
			symbol: 'trackerScheduleHold',
			state: 'keeps-explicit-external-intake-holds-open-ended',
			evidence: 'examples-cases',
			file: 'keeps-explicit-external-intake-holds-open-ended.json'
		},
		[
			{
				name: 'legacy adapter requires a manual launch',
				input: { row, now: Date.parse('2025-01-01T12:00:00.000Z') },
				output: hold
			}
		]
	);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-schedule-hold',
			symbol: 'manualIntakeReason',
			state: 'keeps-explicit-external-intake-holds-open-ended',
			evidence: 'examples-cases',
			file: 'keeps-explicit-external-intake-holds-open-ended.json'
		},
		[{ name: 'shared manual-intake label', input: {}, output: manualIntakeReason }]
	);
});

test('Expires legacy pauses at the exact boundary', () => {
	const createdAt = '2025-01-01T00:00:00.000Z';
	const expiresAt = Date.parse(createdAt) + 86_400_000;
	const row = { schedule_off: '1', clocks: '{}', created_at: createdAt, updated_at: null };
	const before = trackerScheduleHold(row, expiresAt - 1);
	const atExpiry = trackerScheduleHold(row, expiresAt);
	expect(before).toEqual({
		reason: 'Legacy automatic launch pause',
		until: new Date(expiresAt).toISOString()
	});
	expect(atExpiry).toBeNull();
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-schedule-hold',
			symbol: 'trackerScheduleHold',
			state: 'expires-legacy-pauses-at-the-exact-boundary',
			evidence: 'examples-cases',
			file: 'expires-legacy-pauses-at-the-exact-boundary.json'
		},
		[
			{
				name: 'one millisecond before one-day expiry',
				input: { row, now: expiresAt - 1 },
				output: before
			},
			{ name: 'at one-day expiry', input: { row, now: expiresAt }, output: atExpiry }
		]
	);
});

test('Uses the reason from the same stored clock', () => {
	const now = Date.parse('2025-02-03T04:05:06.000Z');
	const clock = nextTrackerClock('example', now, null);
	const until = new Date(now + 86_400_000).toISOString();
	const row = {
		schedule_off: '1',
		schedule_hold_reason: 'Operator maintenance',
		clocks: JSON.stringify({ schedule_off: clock, schedule_hold_reason: clock }),
		created_at: null,
		updated_at: null
	};
	const hold = trackerScheduleHold(row, now + 1);
	const mismatchedRow = {
		...row,
		clocks: JSON.stringify({
			schedule_off: clock,
			schedule_hold_reason: nextTrackerClock('other', now + 1, clock)
		})
	};
	const mismatched = trackerScheduleHold(mismatchedRow, now + 1);
	const described = describeTrackerScheduleHold({
		reason: hold?.reason ?? '',
		until: hold?.until ?? null
	});
	const openEndedDescription = describeTrackerScheduleHold({
		reason: manualIntakeReason,
		until: null
	});
	expect(hold).toEqual({ reason: 'Operator maintenance', until });
	expect(mismatched).toEqual({ reason: 'Legacy automatic launch pause', until });
	expect(described).toBe(`Operator maintenance until ${until}`);
	expect(openEndedDescription).toBe(manualIntakeReason);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-schedule-hold',
			symbol: 'trackerScheduleHold',
			state: 'uses-the-reason-from-the-same-stored-clock',
			evidence: 'examples-cases',
			file: 'uses-the-reason-from-the-same-stored-clock.json'
		},
		[
			{
				name: 'reason and opt-out share their durable clock',
				input: { row, now: now + 1 },
				output: hold
			},
			{
				name: 'reason clock differs from opt-out clock',
				input: { row: mismatchedRow, now: now + 1 },
				output: mismatched
			}
		]
	);
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-schedule-hold',
			symbol: 'describeTrackerScheduleHold',
			state: 'uses-the-reason-from-the-same-stored-clock',
			evidence: 'examples-cases',
			file: 'uses-the-reason-from-the-same-stored-clock.json'
		},
		[
			{
				name: 'temporary hold includes its deadline',
				input: { reason: hold?.reason, until: hold?.until },
				output: described
			},
			{
				name: 'open-ended manual intake omits a deadline',
				input: { reason: manualIntakeReason, until: null },
				output: openEndedDescription
			}
		]
	);
});
