import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	lastDelivery,
	onSummary
} from '../../packages/hub/src/components/projects-sessions/hubHomeNotificationText';
import type { PushQuietHours } from '../../packages/hub/src/lib/networking-security/hubPush.types';

const activeState = 'displays-an-active-quiet-interval';
const noQuietState = 'shows-no-quiet-hours-when-off-or-endpoints-match';
const absentState = 'shows-explicit-absence-of-delivery';
const knownState = 'formats-a-known-delivery-against-the-supplied-day';

test('Displays an active quiet interval', () => {
	const quiet: PushQuietHours = { enabled: true, start: '22:00', end: '08:00' };
	const output = onSummary(quiet);
	expect(output).toBe('Notifications on · quiet 22:00–08:00 Lisbon');
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-home-notification-text',
			symbol: 'onSummary',
			state: activeState,
			evidence: 'examples-cases',
			file: `${activeState}.json`
		},
		[{ name: 'quiet window crosses midnight', input: { quiet }, output }]
	);
});

test('Shows no quiet hours when off or endpoints match', () => {
	const disabled: PushQuietHours = { enabled: false, start: '22:00', end: '08:00' };
	const equal: PushQuietHours = { enabled: true, start: '09:30', end: '09:30' };
	const disabledOutput = onSummary(disabled);
	const equalOutput = onSummary(equal);
	expect([disabledOutput, equalOutput]).toEqual([
		'Notifications on · no quiet hours',
		'Notifications on · no quiet hours'
	]);
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-home-notification-text',
			symbol: 'onSummary',
			state: noQuietState,
			evidence: 'examples-cases',
			file: `${noQuietState}.json`
		},
		[
			{ name: 'disabled quiet hours', input: { quiet: disabled }, output: disabledOutput },
			{ name: 'matching endpoints', input: { quiet: equal }, output: equalOutput }
		]
	);
});

test('Shows explicit absence of delivery', () => {
	const now = Date.UTC(2026, 1, 10, 12, 0);
	const output = lastDelivery(null, now);
	expect(output).toBe('No decision notification has reached this browser yet.');
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-home-notification-text',
			symbol: 'onSummary',
			state: absentState,
			evidence: 'examples-cases',
			file: `${absentState}.json`
		},
		[{ name: 'no browser delivery is recorded', input: { deliveredAt: null, now }, output }]
	);
});

test('Formats a known delivery against the supplied day', () => {
	const now = Date.UTC(2026, 1, 10, 12, 0);
	const deliveredAt = Date.UTC(2026, 1, 10, 10, 30);
	const output = lastDelivery(deliveredAt, now);
	expect(output).toBe('Last sent to this browser: Today 10:30 Lisbon.');
	recordExampleCases(
		{
			unitId: 'hub.function.projects-sessions-hub-home-notification-text',
			symbol: 'onSummary',
			state: knownState,
			evidence: 'examples-cases',
			file: `${knownState}.json`
		},
		[{ name: 'delivery uses supplied Lisbon day', input: { deliveredAt, now }, output }]
	);
});
