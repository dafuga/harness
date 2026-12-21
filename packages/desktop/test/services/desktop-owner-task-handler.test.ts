import { expect, test, vi } from 'vitest';
import { ownerTaskHandler } from '../../src/lib/development-tooling/desktop-initialization/initialize-desktop/desktopRemote';

/** Synthetic owner credential; the token is a fixture value, never a real secret. */
const OWNER_ACTOR_ID = 'fixture-owner';
const credential = {
	origin: 'https://hub.example.invalid',
	principalId: OWNER_ACTOR_ID,
	token: 'fixture-token'
};
const otherActor = { ...credential, principalId: 'fixture-other-actor' };

vi.mock('electron', () => ({ app: {}, powerMonitor: {}, safeStorage: {} }));
test('only the configured Mac owner can reach private tasks and switching accounts hides pending replies', async () => {
	let account = OWNER_ACTOR_ID;
	const request = vi.fn(async () => ({ version: 1, status: 'ready' }));
	const env = {
		HARNESS_TRACKER_OVERVIEW_PUBLISH: '1',
		HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: account,
		HARNESS_HUB_PERSONAL_TASKS_PRIMARY: '1'
	};
	const options = {
		env,
		platform: 'darwin',
		origin: credential.origin,
		active: () => account,
		read: async () => credential,
		request
	};
	for (const off of [
		{ platform: 'linux' },
		{ env: {} },
		{ env: { ...env, HARNESS_HUB_PERSONAL_TASKS_PRIMARY: '0' } },
		{ env: { ...env, HARNESS_TRACKER_OVERVIEW_PUBLISH: '0' } },
		{ origin: 'http://insecure.invalid' },
		{ env: { ...env, HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: ' ' } }
	])
		expect(ownerTaskHandler({ ...options, ...off })).toBeUndefined();
	const input = { version: 1, action: 'list' };
	const handle = ownerTaskHandler(options)!;
	await expect(handle(input)).resolves.toMatchObject({ status: 'ready' });
	expect(request).toHaveBeenCalledExactlyOnceWith(
		JSON.stringify([credential.origin, OWNER_ACTOR_ID]),
		input
	);
	request.mockImplementationOnce(
		async () => ((account = otherActor.principalId), { version: 1, status: 'ready' })
	);
	await expect(handle(input)).resolves.toMatchObject({ status: 'unavailable' });
	await expect(handle(input)).resolves.toMatchObject({ status: 'unavailable' });
	account = OWNER_ACTOR_ID;
	for (const denied of [
		{ read: async () => null },
		{ read: async () => otherActor },
		{ origin: 'https://elsewhere.invalid' },
		{
			request: async () => {
				throw new Error('store failure');
			}
		}
	])
		await expect(ownerTaskHandler({ ...options, ...denied })!(input)).resolves.toEqual({
			version: 1,
			status: 'unavailable'
		});
	expect(request).toHaveBeenCalledTimes(2);
});
