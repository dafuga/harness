import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerHealthDue } from '../../src/services/projects-sessions/tracker-health-service/trackerHealthDue';

const NOW = 100_000_000;
const DAY = 24 * 3600_000;

function namesOf(checks: Array<{ name: string }>): string[] {
	return checks.map(({ name }) => name);
}

test('due-window returns unsent failures and those sent a day or more ago', () => {
	const failing = [{ name: 'a' }, { name: 'b' }, { name: 'c' }] as never;
	const state = {
		checks: {
			a: { ok: false, last_alert: NOW - DAY },
			b: { ok: false, last_alert: NOW - DAY + 1 }
		}
	} as never;
	const due = namesOf(trackerHealthDue(failing, state, 'last_alert', NOW));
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
				name: 'sent exactly a day ago and never-sent failures are due',
				input: { failing: ['a', 'b', 'c'], sent: 'last_alert', now: NOW },
				output: due
			}
		]
	);
});

test('channels track each channel separately and treat zero as sent', () => {
	const failing = [{ name: 'a' }, { name: 'b' }, { name: 'c' }] as never;
	const state = {
		checks: {
			a: { ok: false, last_alert: NOW },
			b: { ok: false, last_fallback: NOW },
			c: { ok: false, last_fallback: 0 }
		}
	} as never;
	const due = namesOf(trackerHealthDue(failing, state, 'last_fallback', NOW));
	const dueEarly = namesOf(trackerHealthDue(failing, state, 'last_fallback', 1000));
	expect(due).toEqual(['a', 'c']);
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
				name: 'fallback channel ignores the alert channel and counts zero as sent',
				input: { failing: ['a', 'b', 'c'], sent: 'last_fallback', now: NOW },
				output: due
			},
			{
				name: 'a recent fallback send is not yet due',
				input: { failing: ['a', 'b', 'c'], sent: 'last_fallback', now: 1000 },
				output: dueEarly
			}
		]
	);
});
