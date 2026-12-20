import { expect, test, vi } from 'vitest';
import {
	formatDeviceLastSeen,
	loadSettingsComputers,
	loadSettingsDevices,
	projectAccountDevices,
	removeSettingsDevice
} from '../../src/components/projects-sessions/hubSettingsHost';
import type { BrowserApi } from '../../src/utils/browserApi';

function mockApi(
	get: (path: string, query?: Record<string, string>) => Promise<unknown>,
	send: (method: string, path: string, body?: unknown) => Promise<unknown> = async () => ({})
): BrowserApi {
	return {
		get: get as BrowserApi['get'],
		send: send as BrowserApi['send']
	} as BrowserApi;
}

test('projectAccountDevices marks the current browser and formats real timestamps', () => {
	const rows = projectAccountDevices({
		currentDeviceId: 'dev-1',
		devices: [
			{ id: 'dev-1', name: 'Work MacBook', lastSeenAt: '2026-12-20T12:00:00Z' },
			{ id: 'dev-2', name: 'Pocket Phone', lastSeenAt: '2026-12-20T11:30:00Z' },
			{ id: 'dev-3', name: 'Spare Tablet', lastSeenAt: 'not-a-date' }
		]
	});
	expect(rows[0]).toMatchObject({ id: 'dev-1', current: true, lastSeenAt: 'This browser' });
	expect(rows[1]?.current).toBe(false);
	expect(rows[1]?.lastSeenAt).toMatch(/^Last seen /);
	expect(rows[2]?.lastSeenAt).toBe('');
	expect(formatDeviceLastSeen('2026-12-20T12:00:00Z', true)).toBe('This browser');
});

test('loadSettingsDevices and removeSettingsDevice use /api/account/devices', async () => {
	const get = vi.fn(async () => ({
		currentDeviceId: 'mac',
		devices: [{ id: 'mac', name: 'Mac', lastSeenAt: '2026-12-20T12:00:00Z' }]
	}));
	const send = vi.fn(async () => ({ ok: true }));
	const api = mockApi(get, send);
	const devices = await loadSettingsDevices(api);
	expect(get).toHaveBeenCalledWith('/api/account/devices');
	expect(devices).toHaveLength(1);
	await removeSettingsDevice(api, 'phone');
	expect(send).toHaveBeenCalledWith('POST', '/api/account/devices', { id: 'phone' });
});

test('loadSettingsComputers summarizes online and offline counts and handles remote-disabled', async () => {
	const get = vi.fn(async () => ({
		computers: [
			{ hostId: 'a', name: 'Mac A', online: true },
			{ hostId: 'b', name: 'Mac B', online: false },
			{ hostId: 'c', name: 'Mac C', online: true }
		]
	}));
	expect(await loadSettingsComputers(mockApi(get))).toEqual({ total: 3, online: 2 });
	expect(get).toHaveBeenCalledWith('/api/remote/hosts', { linked: '1' });

	const disabled = vi.fn(async () => {
		throw Object.assign(new Error('disabled'), { code: 'remote-disabled' });
	});
	expect(await loadSettingsComputers(mockApi(disabled))).toEqual({ total: 0, online: 0 });
});
