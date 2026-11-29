import { test, vi } from 'vitest';
import {
	readHubPush,
	saveQuietHours
} from '../../packages/hub/src/lib/networking-security/hubPush';
import type {
	HubPushSettings,
	PushQuietHours
} from '../../packages/hub/src/lib/networking-security/hubPush.types';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

test('Reads nothing when the Hub offers no notifications', async () => {
	const get = vi.fn(async () => ({ available: false }));
	const send = vi.fn();
	const api = { get, send } as never;

	const reading = await readHubPush(api);

	expect(reading).toBeNull();
	expect(get).toHaveBeenCalledTimes(1);
	expect(get).toHaveBeenCalledWith('/api/push');
	expect(send).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId: 'hub.module.networking-security-hub-push',
			symbol: 'readHubPush',
			state: 'reads-nothing-when-the-hub-offers-no-notifications',
			evidence: 'examples-cases',
			file: 'reads-nothing-when-the-hub-offers-no-notifications.json'
		},
		[
			{
				name: 'a Hub whose push settings report no availability',
				input: { settings: { available: false }, sendCalls: send.mock.calls.length },
				output: reading
			}
		]
	);
});

test('Saves quiet hours through the push root', async () => {
	const quiet: PushQuietHours = { enabled: true, start: '22:00', end: '07:00' };
	const saved: HubPushSettings = {
		available: true,
		publicKey: 'synthetic-public-key',
		quiet,
		browsers: []
	};
	const send = vi.fn(async () => saved);
	const api = { send } as never;

	const result = saveQuietHours(api, quiet);

	await expect(result).resolves.toEqual(saved);
	expect(send).toHaveBeenCalledWith('POST', '/api/push', { quiet });
	recordExampleCases(
		{
			unitId: 'hub.module.networking-security-hub-push',
			symbol: 'readHubPush',
			state: 'saves-quiet-hours-through-the-push-root',
			evidence: 'examples-cases',
			file: 'saves-quiet-hours-through-the-push-root.json'
		},
		[
			{
				name: 'quiet hours from 22:00 to 07:00 saved through the push root',
				input: { quiet },
				output: await result
			}
		]
	);
});
