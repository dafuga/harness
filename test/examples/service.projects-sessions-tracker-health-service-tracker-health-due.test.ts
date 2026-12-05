import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerHealthDue } from '../../src/services/projects-sessions/tracker-health-service/trackerHealthDue';
import type { TrackerHealthCheck } from '../../src/services/projects-sessions/TrackerHealthService.types';
import type { TrackerHealthState } from '../../src/services/projects-sessions/tracker-health-service/trackerHealthState.types';

const NOW = 100_000_000;
const names = (checks: TrackerHealthCheck[]) => checks.map(({ name }) => name);

test('due-window returns unsent failures and those sent a day or more ago', () => {
	const failing = [{ name: 'a' }, { name: 'b' }, { name: 'c' }] as TrackerHealthCheck[];
	const state = {
		checks: {
			a: { ok: false, last_alert: NOW - 86_400_000 },
			b: { ok: false, last_alert: NOW - 86_399_999 }
		}
	} as TrackerHealthState;
	const due = names(trackerHealthDue(failing, state, 'last_alert', NOW));
	expect(due).toEqual(['a', 'c']);
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-health-service-tracker-health-due',
			symbol: 'trackerHealthDue',
			state: 'due-window',
			evidence: 'examples-cases',
			file: 'due-window.json'
		},
		[
			{
				name: 'day old alert is due, one ms short is not',
				input: { now: NOW, sent: 'last_alert' },
				output: due
			}
		]
	);
});

test('channels track each sent time separately and zero counts as sent', () => {
	const failing = [{ name: 'a' }, { name: 'b' }, { name: 'c' }] as TrackerHealthCheck[];
	const state = {
		checks: {
			a: { ok: false, last_alert: NOW },
			b: { ok: false, last_fallback: NOW },
			c: { ok: false, last_fallback: 0 }
		}
	} as TrackerHealthState;
	const dueAtNow = names(trackerHealthDue(failing, state, 'last_fallback', NOW));
	const dueEarly = names(trackerHealthDue(failing, state, 'last_fallback', 1000));
	expect(dueAtNow).toEqual(['a', 'c']);
	expect(dueEarly).toEqual(['a']);
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-health-service-tracker-health-due',
			symbol: 'trackerHealthDue',
			state: 'channels',
			evidence: 'examples-cases',
			file: 'channels.json'
		},
		[
			{
				name: 'fallback channel ignores the alert time',
				input: { now: NOW, sent: 'last_fallback' },
				output: dueAtNow
			},
			{
				name: 'fallback just sent at time 1000 is not due',
				input: { now: 1000, sent: 'last_fallback' },
				output: dueEarly
			}
		]
	);
});
