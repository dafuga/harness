import { expect, test, vi } from 'vitest';
import { render } from 'svelte/server';
import generated from 'virtual:harness-views';
import SettingsPage from '$reports/components/projects-sessions/hub-home/SettingsPage.svelte';
import { views } from '../../src/components/projects-sessions/HubRootPage.views';
import { pageRunner, pageState } from '../../../engine/src/lib/development-tooling/pageRunner';

const plan = views.workspace.settings!;
const devices = [
	{ id: 'dev-1', name: 'Work MacBook', lastSeenAt: '2026-12-20T12:00:00Z' },
	{ id: 'dev-2', name: 'Pocket Phone', lastSeenAt: '2026-12-20T11:30:00Z' },
	{ id: 'dev-3', name: 'Spare Tablet', lastSeenAt: 'not-a-date' }
];
const agents = [
	{ id: 'cos', name: 'Chief of Staff', model: 'Opus 5.5' },
	{ id: 'cos', name: 'Duplicate', model: 'Astra' },
	{ id: 'build', name: 'Builder', model: null }
];
const quiet = { enabled: true, start: '23:30', end: '07:15' };
type Query = Record<string, string>;

function settings(options: { push?: string | null; read?: (operation: string) => unknown } = {}) {
	const { push = 'on' } = options;
	const sent: { query: Query; body: object }[] = [];
	const replies: Record<string, unknown> = {
		devices: { currentDeviceId: 'dev-1', devices },
		linked: { computers: [true, false, true].map((online) => ({ hostId: 'h', online })) }
	};
	const io = vi.fn(async (query: Query, body?: object) => {
		if (!body) return options.read?.(query.operation!) ?? replies[query.operation!];
		sent.push({ query, body });
		return { quiet: { ...quiet, enabled: false } };
	});
	const modules = {
		session: { name: 'Sample Person', signedIn: true, signOut: vi.fn() },
		workspace: { agents },
		preferences: {
			tasks: { split: true, layout: 'board' },
			agents: { defaultAgentId: 'gone', defaultModel: 'Astra' },
			digest: false,
			saved: { tasks: true, agents: true, digest: true },
			start: vi.fn(),
			saveTasks: vi.fn(),
			saveAgents: vi.fn(),
			saveDigest: vi.fn()
		},
		appearance: { theme: 'dark', saved: true, choose: vi.fn() },
		push: {
			device: push,
			quiet: push === null ? null : quiet,
			hours: push === null ? { start: '22:00', end: '08:00' } : quiet,
			turnOn: vi.fn(async () => {}),
			turnOff: vi.fn(async () => {}),
			adopt: vi.fn(),
			forget: vi.fn(async () => {})
		}
	};
	const state = pageState(plan);
	const navigate = vi.fn();
	const runner = pageRunner({ page: 'settings', plan, io, modules, state, navigate });
	const press = (name: string, event?: unknown, args?: object) =>
		(runner.vm.read('actions.' + name) as (event: unknown, args?: object) => Promise<void>)(
			event,
			args
		);
	return { runner, state, io, modules, sent, navigate, press };
}
const html = (body: string) =>
	body
		.replace(/<!--.*?-->/gs, '')
		.replace(/\s+/g, ' ')
		.replaceAll('> <', '><')
		.trim();
const generatedPage = (vm: object) =>
	html(render(generated.settings!, { props: { vm: vm as Record<string, unknown> } }).body);
const act = () => {};

test('the JSON page renders exactly what the hand-written Settings page renders', async () => {
	const page = settings();
	await page.runner.start();
	const written = render(SettingsPage, {
		props: {
			preferences: { split: true, layout: 'board' },
			saved: true,
			change: act,
			accountName: 'Sample Person',
			notificationPreferences: { quiet, digest: false },
			notificationChange: act,
			onTogglePush: act,
			deviceSettings: { notifications: 'on', linkedComputers: { total: 3, online: 2 } },
			agents,
			agentPreferences: { defaultAgentId: 'gone', defaultModel: 'Astra' },
			agentChange: act,
			devices: [
				{ id: 'dev-1', name: 'Work MacBook', lastSeenAt: 'This browser', current: true },
				{
					id: 'dev-2',
					name: 'Pocket Phone',
					lastSeenAt: page.runner.vm.read(
						{ text: 'Last seen {device.lastSeenAt|dayTime}' },
						{ device: devices[1] }
					) as string
				},
				{ id: 'dev-3', name: 'Spare Tablet', lastSeenAt: '' }
			],
			onRemoveDevice: act,
			onOpenComputers: act,
			onLogout: act
		}
	}).body;
	expect(generatedPage(page.runner.vm)).toBe(html(written));
	expect(html(written)).toContain('Last seen 20 Dec');
});

test('before anything loads, and without push, the page matches the unavailable states', () => {
	const page = settings({ push: null });
	page.modules.workspace.agents = [];
	const written = render(SettingsPage, {
		props: {
			preferences: { split: true, layout: 'board' },
			saved: true,
			change: act,
			accountName: 'Sample Person',
			agentChange: act,
			onLogout: act
		}
	}).body;
	expect(generatedPage(page.runner.vm)).toBe(html(written));
});

test.each([
	['blocked', 'Blocked'],
	['install', 'Install app'],
	['unsupported', 'Unavailable']
])('push status %s reads %s and offers no switch', (push, label) => {
	const { vm } = settings({ push }).runner;
	expect(vm.read('values.pushOn')).toBeNull();
	expect(vm.read('values.pushStatus')).toBe(label);
	expect(vm.read('actions.pushOn')).toBeUndefined();
	expect(vm.read('actions.pushOff')).toBeUndefined();
});

test('reads name only registered operations and one failed source leaves the other', async () => {
	const page = settings({
		read: (operation) => {
			if (operation === 'devices') throw Error('offline');
			throw Object.assign(Error('off'), { code: 'remote-disabled' });
		}
	});
	await page.runner.start();
	expect(page.io.mock.calls.map(([query]) => query)).toEqual([
		{ page: 'settings', operation: 'devices' },
		{ page: 'settings', operation: 'linked', 'q.linked': '1' }
	]);
	expect(page.state.status).toEqual({ devices: 'failed', computers: 'ready' });
	const body = generatedPage(page.runner.vm);
	expect(body).toContain('Signed-in devices could not be loaded.');
	expect(body).toContain('0 computers');
	expect(body).toContain('0 online · 0 offline');
});

test('removing a device sends its id and reads the devices again', async () => {
	const page = settings();
	await page.runner.start();
	await page.press('remove', undefined, { id: 'dev-2' });
	expect(page.sent).toEqual([
		{ query: { page: 'settings', operation: 'changeDevices' }, body: { id: 'dev-2' } }
	]);
	expect(page.io).toHaveBeenCalledTimes(4);
	page.io.mockRejectedValueOnce(Error('offline'));
	await page.press('remove', undefined, { id: 'dev-3' });
	expect(generatedPage(page.runner.vm)).toContain('Could not remove this device. Try again.');
	expect((page.state.data.devices as { rows: unknown[] }).rows).toHaveLength(3);
});

test('quiet hours send three values and hand the reply to the push module', async () => {
	const page = settings();
	await page.press('quiet', false);
	expect(page.sent).toEqual([
		{
			query: { page: 'settings', operation: 'changeNotifications' },
			body: { quiet: { enabled: false, start: '23:30', end: '07:15' } }
		}
	]);
	expect(page.modules.push.adopt).toHaveBeenCalledWith({ quiet: { ...quiet, enabled: false } });
	expect(settings({ push: null }).runner.vm.read('actions.quiet')).toBeUndefined();
});

test('device choices reach their module with the other half unchanged', async () => {
	const { press, modules, navigate, sent, runner } = settings();
	expect(runner.vm.read('values.agent')).toBe('cos');
	expect(runner.vm.read('values.agentOptions')).toHaveLength(2);
	await press('layout', 'list');
	expect(modules.preferences.saveTasks).toHaveBeenCalledWith({ split: true, layout: 'list' });
	await press('agent', 'build');
	expect(modules.preferences.saveAgents).toHaveBeenCalledWith({ agent: 'build', model: 'Astra' });
	await press('digest', true);
	expect(modules.preferences.saveDigest).toHaveBeenCalledWith({ digest: true, quiet });
	await press('theme', 'light');
	expect(modules.appearance.choose).toHaveBeenCalledWith({ theme: 'light' });
	await press('openComputers');
	expect(navigate).toHaveBeenCalledWith('computers');
	expect(sent).toEqual([]);
});

test('turning notifications on asks the browser before anything waits', async () => {
	const { press, modules, state } = settings({ push: 'off' });
	const done = press('pushOn', true);
	expect(modules.push.turnOn).toHaveBeenCalledOnce();
	expect(state.page.busy).toBe(true);
	await press('pushOn', true);
	expect(modules.push.turnOn).toHaveBeenCalledOnce();
	await done;
	modules.push.turnOn.mockRejectedValueOnce(Error('denied'));
	await press('pushOn', true);
	expect(state.page).toEqual({
		busy: false,
		failure: 'Notifications could not be turned on. Try again.'
	});
});

test('logging out forgets this browser first, then signs out', async () => {
	const { press, modules } = settings();
	await press('logout');
	expect(modules.push.forget).toHaveBeenCalledBefore(modules.session.signOut);
	expect(modules.session.signOut).toHaveBeenCalledOnce();
});
