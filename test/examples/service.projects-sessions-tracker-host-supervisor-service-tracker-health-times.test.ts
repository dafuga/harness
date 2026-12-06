import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerHealthTimes } from '../../src/services/projects-sessions/tracker-host-supervisor-service/trackerHealthTimes';

const state = 'lists-six-four-hourly-times';

test('The health schedule is six fixed times, four hours apart', () => {
	expect(trackerHealthTimes).toEqual(['00:00', '04:00', '08:00', '12:00', '16:00', '20:00']);
	expect(trackerHealthTimes).toHaveLength(6);
	expect(trackerHealthTimes.every((time) => /^\d{2}:00$/.test(time))).toBe(true);
	expect(
		trackerHealthTimes.slice(1).every((time, index) => {
			const previousHour = Number(trackerHealthTimes[index].slice(0, 2));
			return Number(time.slice(0, 2)) - previousHour === 4;
		})
	).toBe(true);
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-host-supervisor-service-tracker-health-times',
			symbol: 'trackerHealthTimes',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		[{ name: 'fixed six-time health schedule', input: {}, output: trackerHealthTimes }]
	);
});
