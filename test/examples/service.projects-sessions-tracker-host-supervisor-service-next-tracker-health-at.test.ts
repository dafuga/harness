import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { nextTrackerHealthAt } from '../../src/services/projects-sessions/tracker-host-supervisor-service/nextTrackerHealthAt';

test('The first health check is scheduled five minutes after now', () => {
	const now = Date.parse('2026-07-15T09:10:00Z');
	const next = nextTrackerHealthAt(now, true);

	expect(next).toBe(now + 300_000);
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-host-supervisor-service-next-tracker-health-at',
			symbol: 'nextTrackerHealthAt',
			state: 'first-check-runs-five-minutes-after-start',
			evidence: 'examples-cases',
			file: 'first-check-runs-five-minutes-after-start.json'
		},
		[
			{
				name: 'first health check starts after the fixed startup delay',
				input: { now, first: true },
				output: next
			}
		]
	);
});

test('After the first check the next slot is the next 4-hour Lisbon wall-clock slot', () => {
	const summerNow = Date.parse('2026-07-15T09:10:00Z');
	const summerNext = nextTrackerHealthAt(summerNow, false);
	const winterNow = Date.parse('2026-11-16T23:30:00Z');
	const winterNext = nextTrackerHealthAt(winterNow, false);

	expect(new Date(summerNext).toISOString()).toBe('2026-07-15T11:00:00.000Z');
	expect(new Date(winterNext).toISOString()).toBe('2026-11-17T00:00:00.000Z');
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-host-supervisor-service-next-tracker-health-at',
			symbol: 'nextTrackerHealthAt',
			state: 'later-checks-use-next-four-hour-lisbon-slot',
			evidence: 'examples-cases',
			file: 'later-checks-use-next-four-hour-lisbon-slot.json'
		},
		[
			{
				name: 'summer UTC offset advances to noon Lisbon time',
				input: { now: summerNow, first: false },
				output: summerNext
			},
			{
				name: 'winter UTC offset advances to midnight Lisbon time',
				input: { now: winterNow, first: false },
				output: winterNext
			}
		]
	);
});

test('Standing exactly on a slot returns the following slot', () => {
	const now = Date.parse('2026-11-16T12:00:00Z');
	const next = nextTrackerHealthAt(now, false);

	expect(next).toBe(Date.parse('2026-11-16T16:00:00Z'));
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-host-supervisor-service-next-tracker-health-at',
			symbol: 'nextTrackerHealthAt',
			state: 'slot-is-strictly-after-now',
			evidence: 'examples-cases',
			file: 'slot-is-strictly-after-now.json'
		},
		[
			{
				name: 'an exact noon Lisbon slot advances to 16:00',
				input: { now, first: false },
				output: next
			}
		]
	);
});
