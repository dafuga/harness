import { expect, test } from 'vitest';
import { render } from 'svelte/server';
import {
	collectModelOptions,
	formatDeviceNotificationStatus,
	formatLinkedComputersSummary,
	formatQuietHoursHelp,
	formatSettingsSubtitle,
	normalizeAgentOptions,
	readAgentPreferences,
	readNotificationPreferences,
	readTaskPreferences,
	saveAgentPreferences,
	saveNotificationPreferences,
	saveTaskPreferences
} from '../../src/lib/projects-sessions/hub-home/SettingsFactory';
import ListRow from '../../src/components/projects-sessions/hub-home/ListRow.svelte';
import SettingsPage from '../../src/components/projects-sessions/hub-home/SettingsPage.svelte';

function memoryStore() {
	const values = new Map<string, string>();
	return {
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => void values.set(key, value)
	};
}

test('task preferences persist only for their signed-in account', () => {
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
	const throwing = {
		...storage,
		setItem: () => {
			throw Error();
		}
	};
	expect(saveTaskPreferences('a', prefs, throwing)).toBe(false);
});

test('notification preferences validate quiet hours and digest per account', () => {
	const storage = memoryStore();
	const prefs = { quiet: { enabled: false, start: '23:30', end: '07:15' }, digest: true };
	expect(saveNotificationPreferences('a', prefs, storage)).toBe(true);
	expect(readNotificationPreferences('a', storage)).toEqual(prefs);
	expect(readNotificationPreferences('b', storage)).toEqual({
		quiet: { enabled: true, start: '22:00', end: '08:00' },
		digest: false
	});
	const bad = { quiet: { enabled: true, start: '25:99', end: 'bad' }, digest: true };
	expect(saveNotificationPreferences('c', bad, storage)).toBe(true);
	expect(readNotificationPreferences('c', storage)).toEqual({
		quiet: { enabled: true, start: '22:00', end: '08:00' },
		digest: true
	});
	expect(saveNotificationPreferences(undefined, prefs, storage)).toBe(false);
});

test('agent preferences persist trimmed ids and models per account', () => {
	const storage = memoryStore();
	const input = { defaultAgentId: '  cos  ', defaultModel: '  Astra  ' };
	expect(saveAgentPreferences('a', input, storage)).toBe(true);
	expect(readAgentPreferences('a', storage)).toEqual({
		defaultAgentId: 'cos',
		defaultModel: 'Astra'
	});
	expect(readAgentPreferences('b', storage)).toEqual({
		defaultAgentId: null,
		defaultModel: null
	});
	expect(
		saveAgentPreferences(undefined, { defaultAgentId: 'x', defaultModel: null }, storage)
	).toBe(false);
});

test('formatters cover subtitle, quiet hours, push status, computers, agents, and models', () => {
	expect(formatSettingsSubtitle('Daniel', 4)).toBe('Daniel · signed in on 4 devices');
	expect(formatSettingsSubtitle('Daniel', 1)).toBe('Daniel · signed in on 1 device');
	expect(formatSettingsSubtitle('Daniel', null)).toBe('Daniel');
	expect(formatSettingsSubtitle(undefined, 2)).toBe('Signed in on 2 devices');
	expect(formatSettingsSubtitle()).toBe('');
	expect(formatQuietHoursHelp({ enabled: true, start: '22:00', end: '08:00' })).toBe(
		'Hold everything that can wait, 22:00 to 08:00 Lisbon.'
	);
	expect(formatDeviceNotificationStatus('on')).toBe('On');
	expect(formatDeviceNotificationStatus('off')).toBe('Off');
	expect(formatDeviceNotificationStatus('blocked')).toBe('Blocked');
	expect(formatDeviceNotificationStatus('install')).toBe('Install app');
	expect(formatDeviceNotificationStatus('unsupported')).toBe('Unavailable');
	expect(formatDeviceNotificationStatus(null)).toBe('Unavailable');
	expect(formatLinkedComputersSummary({ total: 1, online: 1 })).toEqual({
		title: '1 computer',
		subtitle: '1 online · 0 offline'
	});
	expect(formatLinkedComputersSummary({ total: 3, online: 2 })).toEqual({
		title: '3 computers',
		subtitle: '2 online · 1 offline'
	});
	expect(formatLinkedComputersSummary(null)).toBeNull();
	const agents = [
		{ id: 'cos', name: 'Chief of Staff', model: 'Opus 5.5' },
		{ id: 'cos', name: 'Duplicate', model: 'Astra' },
		{ id: 'ember', name: 'Ember', model: 'Ember' },
		{ id: ' ', name: 'Bad', model: '' }
	];
	expect(normalizeAgentOptions(agents)).toEqual([
		{ value: 'cos', label: 'Chief of Staff' },
		{ value: 'ember', label: 'Ember' }
	]);
	expect(collectModelOptions(agents, ['Gemini Neon', 'Opus 5.5'])).toEqual([
		'Gemini Neon',
		'Opus 5.5',
		'Astra',
		'Ember'
	]);
	expect(collectModelOptions(null, null)).toEqual([]);
});

test('a list row draws its switch, select, choices and what it cannot read', () => {
	const body = (control: object, title = 'Quiet hours') =>
		render(ListRow, { props: { title, quietLine: 'Help.', control } as never }).body;
	const sw = body({ value: true, changed: () => {} });
	expect(sw).toContain('role="switch"');
	expect(sw).toContain('aria-label="Quiet hours"');
	expect(sw).toContain('aria-checked="true"');
	const options = [{ value: 'cos', label: 'Chief of Staff' }];
	const sel = body({ value: 'cos', as: 'select', id: 'set-agent', options, changed: () => {} });
	expect(sel).toContain('<select');
	expect(sel).toContain('id="set-agent"');
	expect(sel).toContain('Chief of Staff');
	const choices = body({ value: 'cos', options, changed: () => {} });
	expect(choices).toContain('aria-pressed="true"');
	expect(body({ value: null })).toContain('Unavailable');
	const failed = render(ListRow, { props: { title: '', notice: { error: 'No answer.' } } }).body;
	expect(failed).toContain('Could not load');
	expect(failed).not.toContain('data-field="title"');
});

test('Settings renders selected layout and Dark/Light appearance without legacy chrome', () => {
	const { body } = render(SettingsPage, {
		props: { preferences: { split: false, layout: 'list' }, change: () => {}, saved: true }
	});
	expect(body).toContain('data-harness-component="settings-page"');
	expect(body).toContain('data-part="SettingsPage"');
	expect(body).toContain('Split work and personal');
	expect(body).toContain('aria-checked="false"');
	expect(body).toMatch(/aria-pressed="true"[^>]*>\s*List/);
	expect(body).toContain('Colours');
	expect(body).not.toContain('System');
	expect(body).not.toContain('Send feedback');
	expect(body).not.toContain('Daniel');
	expect(body).not.toContain('>Account<');
});

test('Settings renders all prototype groups with real data and Log out at bottom', () => {
	const { body } = render(SettingsPage, {
		props: {
			preferences: { split: true, layout: 'board' },
			saved: true,
			change: () => {},
			accountName: 'Sample Person',
			notificationPreferences: {
				quiet: { enabled: true, start: '22:00', end: '08:00' },
				digest: false
			},
			notificationChange: () => {},
			onTogglePush: () => {},
			deviceSettings: { notifications: 'on', linkedComputers: { total: 3, online: 2 } },
			agents: [
				{ id: 'cos', name: 'Chief of Staff', model: 'Opus 5.5' },
				{ id: 'build', name: 'Builder', model: 'Astra' }
			],
			agentPreferences: { defaultAgentId: 'cos', defaultModel: 'Astra' },
			agentChange: () => {},
			devices: [
				{ id: 'mac', name: 'Work MacBook', lastSeenAt: 'This browser', current: true },
				{ id: 'phone', name: 'Pocket Phone', lastSeenAt: 'Active 12m ago' }
			],
			onRemoveDevice: () => {},
			onConnectDevice: () => {},
			onOpenComputers: () => {},
			onLogout: () => {}
		}
	});
	const expected = [
		'Sample Person · signed in on 2 devices',
		'Hold everything that can wait, 22:00 to 08:00 Lisbon.',
		'30-minute digest',
		'Default agent',
		'Model for new tasks',
		'Signed-in devices',
		'This device',
		'Remove Pocket Phone',
		'Connect a device',
		'Your computers',
		'3 computers',
		'2 online · 1 offline',
		'Log out'
	];
	for (const text of expected) expect(body).toContain(text);
	expect(body).not.toContain('Send feedback');
	expect(body).not.toContain('System');
});
