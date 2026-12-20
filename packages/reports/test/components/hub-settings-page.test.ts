import { test, expect } from 'vitest';
import { render } from 'svelte/server';
import {
	formatDeviceNotificationStatus,
	formatDigestSummary,
	formatLinkedComputersStatus,
	formatQuietHoursSummary,
	readNotificationPreferences,
	readTaskPreferences,
	saveNotificationPreferences,
	saveTaskPreferences
} from '../../src/lib/projects-sessions/hub-home/SettingsFactory';
import SettingRow from '../../src/components/projects-sessions/hub-home/SettingRow.svelte';
import SettingsPage from '../../src/components/projects-sessions/hub-home/SettingsPage.svelte';

function memoryStore() {
	const values = new Map<string, string>();
	return {
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => {
			values.set(key, value);
		}
	};
}

test('scope icons and layout persist only for their signed-in account', () => {
	const storage = memoryStore();
	const prefs = { split: false, layout: 'list' as const };
	expect(saveTaskPreferences('a', prefs, storage)).toBe(true);
	expect(readTaskPreferences('a', storage)).toEqual(prefs);
	expect(readTaskPreferences('b', storage)).toEqual({ split: true, layout: 'board' });
	expect(saveTaskPreferences(undefined, prefs, storage)).toBe(false);
	expect(readTaskPreferences('a', { ...storage, getItem: () => '{' })).toEqual({
		split: true,
		layout: 'board'
	});
	expect(
		saveTaskPreferences('a', prefs, {
			...storage,
			setItem: () => {
				throw Error();
			}
		})
	).toBe(false);
});

test('notification preferences validate quiet hours and digest per account without mutating others', () => {
	const storage = memoryStore();
	const defaults = { quiet: { enabled: true, start: '22:00', end: '08:00' }, digest: '30m' };
	const prefs = {
		quiet: { enabled: true, start: '23:15', end: '07:30' },
		digest: 'daily' as const
	};
	expect(saveNotificationPreferences('a', prefs, storage)).toBe(true);
	expect(readNotificationPreferences('a', storage)).toEqual(prefs);
	expect(readNotificationPreferences('b', storage)).toEqual(defaults);
	expect(saveNotificationPreferences(undefined, prefs, storage)).toBe(false);
	expect(
		saveNotificationPreferences(
			'a',
			{ ...prefs, quiet: { ...prefs.quiet, start: '25:00' } },
			storage
		)
	).toBe(false);
	expect(
		saveNotificationPreferences('a', { ...prefs, quiet: { ...prefs.quiet, end: '7:30' } }, storage)
	).toBe(false);
	expect(
		saveNotificationPreferences('a', { ...prefs, digest: 'weekly' as unknown as 'daily' }, storage)
	).toBe(false);
	expect(readNotificationPreferences('a', { ...storage, getItem: () => '{' })).toEqual(defaults);
	expect(
		readNotificationPreferences('a', {
			...storage,
			getItem: () =>
				JSON.stringify({ quiet: { enabled: 'yes', start: '99:99', end: '07:00' }, digest: 'bad' })
		})
	).toEqual({ quiet: { enabled: true, start: '22:00', end: '07:00' }, digest: '30m' });
	expect(
		saveNotificationPreferences('a', prefs, {
			...storage,
			setItem: () => {
				throw Error();
			}
		})
	).toBe(false);
});

test('settings display formatters return quiet status text and Unavailable for invalid data', () => {
	expect(formatQuietHoursSummary({ enabled: true, start: '22:00', end: '08:00' })).toBe(
		'Quiet 22:00–08:00 Lisbon'
	);
	expect(formatQuietHoursSummary({ enabled: false, start: '22:00', end: '08:00' })).toBe(
		'No quiet hours'
	);
	expect(formatQuietHoursSummary({ enabled: true, start: '22:00', end: '22:00' })).toBe(
		'No quiet hours'
	);
	expect(formatQuietHoursSummary({ enabled: true, start: '24:00', end: '08:00' })).toBe(
		'Unavailable'
	);
	expect(formatQuietHoursSummary(null)).toBe('Unavailable');
	expect(formatDigestSummary('off')).toBe('Off');
	expect(formatDigestSummary('30m')).toBe('Every 30 minutes');
	expect(formatDigestSummary('daily')).toBe('Daily');
	expect(formatDigestSummary(undefined)).toBe('Unavailable');
	expect(formatDeviceNotificationStatus('on')).toBe('Enabled on this device');
	expect(formatDeviceNotificationStatus('off')).toBe('Off on this device');
	expect(formatDeviceNotificationStatus('blocked')).toBe('Blocked in browser settings');
	expect(formatDeviceNotificationStatus('install')).toBe('Add to Home Screen to enable');
	expect(formatDeviceNotificationStatus('unsupported')).toBe('Unsupported on this browser');
	expect(formatDeviceNotificationStatus(null)).toBe('Unavailable');
	expect(formatLinkedComputersStatus({ total: 3, online: 2 })).toBe('3 linked (2 online)');
	expect(formatLinkedComputersStatus({ total: 0, online: 0 })).toBe('None linked');
	expect(formatLinkedComputersStatus({ total: 1, online: 2 })).toBe('Unavailable');
	expect(formatLinkedComputersStatus({ total: -1, online: 0 })).toBe('Unavailable');
	expect(formatLinkedComputersStatus(undefined)).toBe('Unavailable');
});

test('SettingRow handles switches, option groups, read-only status, and unavailable values', () => {
	const missing = render(SettingRow, {
		props: { name: 'Quiet window', help: 'Window', value: null, status: 'Not connected' }
	}).body;
	expect(missing).toContain('Not connected');
	expect(missing).not.toContain('role="switch"');

	const readOnlySwitch = render(SettingRow, {
		props: { name: 'Quiet hours', help: 'Hold alerts', value: true }
	}).body;
	expect(readOnlySwitch).toContain('role="switch"');
	expect(readOnlySwitch).toContain('aria-checked="true"');
	expect(readOnlySwitch).toContain('disabled');

	const readOnlyText = render(SettingRow, {
		props: { name: 'Browser notifications', help: 'Status', value: 'Enabled on this device' }
	}).body;
	expect(readOnlyText).toContain('Enabled on this device');
	expect(readOnlyText).not.toContain('role="group"');
});

test('Settings renders the selected layout and a labeled split control alongside appearance', () => {
	const { body } = render(SettingsPage, {
		props: { preferences: { split: false, layout: 'list' }, change: () => {}, saved: true }
	});
	expect(body).toContain('Split work and personal');
	expect(body).toContain('aria-checked="false"');
	expect(body).toMatch(/aria-pressed="true"[^>]*>\s*List/);
	expect(body).toContain('Appearance');
	expect(body).not.toContain('Notifications');
	expect(body).not.toContain('Devices');
	expect(body).not.toContain('Daniel');
});

test('Settings renders quiet hours, digest, and device status without account mutation controls', () => {
	const { body } = render(SettingsPage, {
		props: {
			preferences: { split: true, layout: 'board' },
			saved: true,
			change: () => {},
			notificationPreferences: {
				quiet: { enabled: true, start: '22:00', end: '08:00' },
				digest: 'daily'
			},
			notificationSaved: false,
			notificationChange: () => {},
			deviceSettings: {
				notifications: 'blocked',
				linkedComputers: null
			}
		}
	});
	expect(body).toContain('Notifications');
	expect(body).toContain('Quiet hours');
	expect(body).toContain('Quiet 22:00–08:00 Lisbon');
	expect(body).toMatch(/aria-pressed="true"[^>]*>\s*Daily/);
	expect(body).toContain('Notification preferences will reset when the app closes.');
	expect(body).toContain('Devices');
	expect(body).toContain('Blocked in browser settings');
	expect(body).toContain('Unavailable');
	expect(body).not.toContain('Sign out');
	expect(body).not.toContain('Unlink');
	expect(body).not.toContain('Daniel');
});
