import { randomUUID } from 'node:crypto';
import { expect, test, vi } from 'vitest';
import { startTrackerProviderSignIn } from '../../../src/utils/projects-sessions/startTrackerProviderSignIn';
import type { DeviceLoginIntent } from '../../../src/utils/projects-sessions/trackerDeviceSignIn.types';

test('deduplicates delivery and probes the same adapter before confirming', async () => {
	const finish = vi.fn();
	const waiting = vi.fn();
	const login = vi.fn(async (_provider, expiresAt, show) => {
		show({ provider: 'codex', code: 'MOCK-1234', expiresAt });
		return true;
	});
	const verify = vi.fn(async () => 'missing' as const);
	const start = startTrackerProviderSignIn(
		() => 0,
		() => ({ finish, waiting }),
		{ login, verify }
	);
	const intent: DeviceLoginIntent = {
		id: randomUUID(),
		node: 'dcnuc3',
		provider: 'codex',
		expiresAt: new Date(60000).toISOString()
	};
	const { signal } = new AbortController();
	expect(start(intent, signal)).toBe(true);
	expect(start(intent, signal)).toBe(true);
	await vi.waitFor(() => expect(finish).toHaveBeenCalledWith(false));
	expect(login).toHaveBeenCalledTimes(1);
	expect(waiting).toHaveBeenCalledTimes(1);
	expect(verify).toHaveBeenCalledWith('codex');
});
