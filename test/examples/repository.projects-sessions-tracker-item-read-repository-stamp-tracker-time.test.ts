import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	launchRequestedAt,
	stampTrackerTime
} from '../../src/repositories/projects-sessions/tracker-item-read-repository/stampTrackerTime';
import type { TrackerItemRow } from '../../src/repositories/projects-sessions/TrackerItemReadRepository.types';

const unitId = 'repository.projects-sessions-tracker-item-read-repository-stamp-tracker-time';

const meta = (state: string) => ({
	unitId,
	symbol: 'stampTrackerTime',
	state,
	evidence: 'examples-cases',
	file: `${state}.json`
});

test("Formats an instant on the given time zone's 24-hour clock", () => {
	const afternoon = Date.UTC(2026, 0, 2, 3, 4);
	const midnight = Date.UTC(2026, 0, 2, 0, 5);
	const utcAfternoon = stampTrackerTime(afternoon, 'UTC');
	const utcMidnight = stampTrackerTime(midnight, 'UTC');
	const tokyoAfternoon = stampTrackerTime(afternoon, 'Asia/Tokyo');

	expect(utcAfternoon).toBe('2026-01-02 03:04');
	expect(utcMidnight).toBe('2026-01-02 00:05');
	expect(tokyoAfternoon).toBe('2026-01-02 12:04');
	recordExampleCases(meta('formats-instant-on-zone-clock'), [
		{
			name: 'UTC clock reads 03:04 for 2026-01-02 03:04 UTC',
			input: { ms: afternoon, timeZone: 'UTC' },
			output: utcAfternoon
		},
		{
			name: 'UTC midnight hour reads 00 in 24-hour form',
			input: { ms: midnight, timeZone: 'UTC' },
			output: utcMidnight
		},
		{
			name: 'Asia/Tokyo clock reads 12:04 for the same instant',
			input: { ms: afternoon, timeZone: 'Asia/Tokyo' },
			output: tokyoAfternoon
		}
	]);
});

test('Reads the launch request time from the auto clock', () => {
	const launched = launchRequestedAt(
		{
			clocks: JSON.stringify({ auto: '001767225600000-000000-mac' }),
			updated_at: '2020-01-01T00:00:00.000Z'
		} as TrackerItemRow,
		5
	);

	expect(launched).toBe(1767225600000);
	recordExampleCases(meta('launch-time-from-auto-clock'), [
		{
			name: 'auto clock milliseconds win over updated_at and now',
			input: {
				clocks: { auto: '001767225600000-000000-mac' },
				updated_at: '2020-01-01T00:00:00.000Z',
				now: 5
			},
			output: launched
		}
	]);
});

test('Falls back to the update time and then to now', () => {
	const fromUpdate = launchRequestedAt(
		{ clocks: '{}', updated_at: '2026-01-01T00:00:00.000Z' } as TrackerItemRow,
		5
	);
	const fromNow = launchRequestedAt({ clocks: '{}', updated_at: null } as TrackerItemRow, 5);

	expect(fromUpdate).toBe(1767225600000);
	expect(fromNow).toBe(5);
	recordExampleCases(meta('launch-time-falls-back-to-updated-then-now'), [
		{
			name: 'no auto clock falls back to updated_at',
			input: { clocks: {}, updated_at: '2026-01-01T00:00:00.000Z', now: 5 },
			output: fromUpdate
		},
		{
			name: 'no auto clock and no updated_at falls back to now',
			input: { clocks: {}, updated_at: null, now: 5 },
			output: fromNow
		}
	]);
});
