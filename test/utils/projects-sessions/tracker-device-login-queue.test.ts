import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { trackerDeviceLoginQueue } from '../../../src/utils/projects-sessions/trackerDeviceLoginQueue';
import type { DeviceLoginIntent } from '../../../src/utils/projects-sessions/trackerDeviceSignIn.types';

test('returns an intent only to the selected target, coalesces duplicates and evicts expiry', () => {
	let now = 0;
	const queue = trackerDeviceLoginQueue(() => now);
	const request: DeviceLoginIntent = {
		node: 'dcnuc3',
		id: randomUUID(),
		provider: 'codex',
		expiresAt: new Date(60000).toISOString()
	};
	expect(queue.request(request)).toBe(true);
	expect(queue.request({ ...request, id: randomUUID() })).toBe(true);
	expect(queue.offers('harbor-mbp-2')).toEqual([]);
	expect(queue.offers('dcnuc3')).toEqual([request]);
	now = 60000;
	expect(queue.offers('dcnuc3')).toEqual([]);
	expect(queue.request(request)).toBe(false);
});
