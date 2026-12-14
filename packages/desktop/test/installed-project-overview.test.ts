import { expect } from '../../../test/verificationExpect';
import { test, vi } from 'vitest';
import { LocalOperationsService } from '../src/lib/development-tooling/desktop-initialization/LocalOperationsService';
import { ProjectSyncService } from '../src/services/projects-sessions/ProjectSyncService';
import { localFixture } from './local-transport-fixture';
import {
	local,
	hubOverview,
	origin,
	overviewPath,
	connection,
	connectHubWindow
} from './installed-project-overview-fixture';

const reader = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('../../reports/src/lib/projects-sessions/project-overview/readProjectOverview', () => ({
	readProjectOverview: reader.read
}));

test('a signed-in owner reads the Hub overview with one exact GET and no query or body', async () => {
	reader.read.mockReset();
	const hub = connection({});
	expect(await hub.service.overview()).toEqual(hubOverview);
	expect(hub.overviewRequests).toEqual([{ method: 'GET', url: overviewPath, body: null }]);
	expect(reader.read).not.toHaveBeenCalled();
}, 30000);

test('a signed-out installed Desktop asks the Hub for nothing and shows unavailable', async () => {
	const hub = connection({ signedIn: false });
	expect(await hub.service.overview()).toEqual({ status: 'unavailable' });
	expect(hub.overviewRequests).toEqual([]);
}, 30000);

test.each([401, 403, 404, 500])(
	'a Hub answer of %s is unavailable, never a local fallback',
	async (status) => {
		reader.read.mockReset();
		const hub = connection({ status, body: { error: 'refused' } });
		expect(await hub.service.overview()).toEqual({ status: 'unavailable' });
		expect(reader.read).not.toHaveBeenCalled();
	},
	30000
);

test.each([
	{ status: 'unavailable' },
	{ status: 'ready', projects: [] },
	{ status: 'ready', projects: 'not-a-list', machines: [] }
])(
	'a malformed Hub overview %j is unavailable',
	async (body) => {
		const hub = connection({ body });
		expect(await hub.service.overview()).toEqual({ status: 'unavailable' });
	},
	30000
);

test('an unreachable Hub is unavailable, not a snapshot of nothing', async () => {
	reader.read.mockReset();
	const hub = connection({ unreachable: true });
	expect(await hub.service.overview()).toEqual({ status: 'unavailable' });
	expect(reader.read).not.toHaveBeenCalled();
}, 30000);

test('an overview answered after the session changed is discarded as unavailable', async () => {
	const hub = connection({ switchDuringRead: true });
	expect(await hub.service.overview()).toEqual({ status: 'unavailable' });
}, 30000);

test('a Hub-configured operation takes no fields and never reads the local tracker', async () => {
	reader.read.mockReset();
	const operations = new LocalOperationsService({
		bridge: {} as never,
		control: {} as never,
		hubOverview: async () => hubOverview
	});
	expect(await operations.handle({ method: 'projectOverview', input: {} } as never)).toEqual(
		hubOverview
	);
	await expect(
		operations.handle({ method: 'projectOverview', input: { url: 'http://127.0.0.1:1/' } } as never)
	).rejects.toThrow('This operation takes no fields.');
	expect(reader.read).not.toHaveBeenCalled();
});

test('a window of a Desktop with a Hub reads the owner overview through its native account', async () => {
	reader.read.mockReset();
	reader.read.mockResolvedValue(local);
	const hub = connection({});
	const f = await localFixture();
	const client = connectHubWindow(f, hub.service);
	expect(await client.request('projectOverview')).toEqual(hubOverview);
	expect(reader.read).not.toHaveBeenCalled();
	expect(hub.overviewRequests).toHaveLength(1);
}, 30000);

test('a signed-in Mac approves an exact draft revision through its local window', async () => {
	const version = { id: '77ecc6dd-7d69-4c9c-9981-2804ecc6f93c', revision: 2 };
	const result = { ...version, status: 'sent' };
	const hub = connection({ body: result });
	await hub.service.status();
	const f = await localFixture();
	const client = connectHubWindow(f, hub.service);
	const approval = { ...version, action: 'send' };
	expect(await client.request('outgoingDrafts', approval)).toEqual(result);
	expect(hub.overviewRequests).toEqual([
		{
			method: 'POST',
			url: origin + '/api/outgoing-drafts',
			body: JSON.stringify(approval)
		}
	]);
	const guest = f.connect(f.window());
	await expect(guest.request('outgoingDrafts', approval)).rejects.toThrow(/Sign in/);
}, 30000);

test('a window of a Desktop without a Hub keeps reading the local tracker', async () => {
	reader.read.mockReset();
	reader.read.mockResolvedValue(local);
	const f = await localFixture();
	expect(await f.connect(f.window()).request('projectOverview')).toEqual(local);
	expect(reader.read).toHaveBeenCalledTimes(1);
}, 30000);

test('a desktop app with a Hub re-reads the owner overview on its interval and stops when told', async () => {
	vi.useFakeTimers();
	try {
		const hub = connection({});
		const sync = new ProjectSyncService({
			refresh: async () => {
				await hub.service.overview();
			}
		});
		sync.start();
		await vi.advanceTimersByTimeAsync(30000);
		expect(hub.overviewRequests).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(30000);
		expect(hub.overviewRequests).toHaveLength(2);
		sync.stop();
		await vi.advanceTimersByTimeAsync(90000);
		expect(hub.overviewRequests).toHaveLength(2);
	} finally {
		vi.useRealTimers();
	}
});
