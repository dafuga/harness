import { test, vi } from 'vitest';
import { readHubPush, saveQuietHours } from '../../src/lib/networking-security/hubPush';
import type {
	HubPushSettings,
	PushQuietHours
} from '../../src/lib/networking-security/hubPush.types';
import { recordExampleCases } from '../../../../test/support/recordExampleCases';
import { expect } from '../../../../test/verificationExpect';
import { browserApi } from '../../src/routes/browserApi';

function pushEndpoint(reply: unknown) {
	const request = vi.fn<(...args: Parameters<typeof fetch>) => ReturnType<typeof fetch>>(async () =>
		Response.json(reply)
	);
	const fetcher = Object.assign(request, { preconnect() {} });
	return { api: browserApi(fetcher), request };
}

test('Reads nothing when the Hub offers no notifications', async () => {
	const settings = { available: false };
	const { api, request } = pushEndpoint(settings);

	const reading = await readHubPush(api);

	expect(reading).toBeNull();
	expect(request).toHaveBeenCalledTimes(1);
	expect(request).toHaveBeenCalledWith('/api/push', expect.objectContaining({ method: 'GET' }));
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
				input: { settings, method: request.mock.calls[0]?.[1]?.method },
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
	const { api, request } = pushEndpoint(saved);

	const result = await saveQuietHours(api, quiet);

	expect(result).toEqual(saved);
	expect(request).toHaveBeenCalledWith(
		'/api/push',
		expect.objectContaining({ method: 'POST', body: JSON.stringify({ quiet }) })
	);
	recordExampleCases(
		{
			unitId: 'hub.module.networking-security-hub-push',
			symbol: 'saveQuietHours',
			state: 'saves-quiet-hours-through-the-push-root',
			evidence: 'examples-cases',
			file: 'saves-quiet-hours-through-the-push-root.json'
		},
		[
			{
				name: 'quiet hours from 22:00 to 07:00 saved through the push root',
				input: { quiet },
				output: result
			}
		]
	);
});
