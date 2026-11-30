import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerHealthDue } from '../../src/services/projects-sessions/tracker-health-service/trackerHealthDue';
import type { TrackerHealthCheck } from '../../src/services/projects-sessions/TrackerHealthService.types';
import type { TrackerHealthState } from '../../src/services/projects-sessions/tracker-health-service/trackerHealthState.types';

const unitId = 'service.projects-sessions-tracker-health-service-tracker-health-due';
const symbol = 'trackerHealthDue';
const now = 1_000_000_000_000;
const failing = [{ name: 'disk' }, { name: 'memory' }, { name: 'load' }] as TrackerHealthCheck[];

const names = (checks: TrackerHealthCheck[]): string[] => checks.map(({ name }) => name);
const state: TrackerHealthState = {
	checks: {
		disk: { ok: false, last_alert: now - 3_600_000 },
		memory: { ok: false, last_alert: now - 86_400_000 }
	}
};

test('Returns failures never sent or sent a day or more ago', () => {
	const output = trackerHealthDue(failing, state, 'last_alert', now);

	expect(names(output)).toEqual(['memory', 'load']);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'returns-unsent-and-day-old-failures',
			evidence: 'examples-cases',
			file: 'returns-unsent-and-day-old-failures.json'
		},
		[
			{
				name: 'disk alerted an hour ago is held back while memory alerted a day ago and load was never alerted',
				input: { failing, state, sent: 'last_alert', now },
				output
			}
		]
	);
});

test('Judges each channel by its own sent time', () => {
	const output = trackerHealthDue(failing, state, 'last_fallback', now);

	expect(names(output)).toEqual(['disk', 'memory', 'load']);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'uses-the-requested-channel-field',
			evidence: 'examples-cases',
			file: 'uses-the-requested-channel-field.json'
		},
		[
			{
				name: 'no check has a fallback send time, so every failure is due on that channel',
				input: { failing, state, sent: 'last_fallback', now },
				output
			}
		]
	);
});

test('Returns nothing when no check is failing', () => {
	const state: TrackerHealthState = { checks: {} };
	const output = trackerHealthDue([], state, 'last_alert', 0);

	expect(output).toEqual([]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'returns-empty-for-no-failures',
			evidence: 'examples-cases',
			file: 'returns-empty-for-no-failures.json'
		},
		[
			{
				name: 'an empty failing list returns an empty list regardless of recorded state',
				input: { failing: [], state, sent: 'last_alert', now: 0 },
				output
			}
		]
	);
});
