import { expect, test, vi } from 'vitest';
import type { OwnerHomeSnapshot } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { homeKey } from '../../src/routes/api/hub-home/homeStore';
import type { OverviewBucket } from '../../src/routes/api/tracker-overview/trackerOverviewCache.types';
import { serveSearch } from '../../src/lib/factories/SearchServerFactory';
import {
	createHubSearchIndexStore,
	projectHomeSnapshotToSearchEntries,
	projectVaultNamesToSearchEntries
} from '../../src/lib/factories/searchHubAdapter';
import type { HubSearchVaultName } from '../../src/lib/factories/searchHubAdapter.types';

const NOW = Date.parse('2026-12-20T12:00:00Z');
const NOW_ISO = new Date(NOW).toISOString();

function memoryBucket(initial: Record<string, string> = {}) {
	const data = new Map(Object.entries(initial));
	const get = vi.fn(async (key: string) => {
		const raw = data.get(key);
		return raw === undefined ? null : { text: async () => raw };
	});
	const put = vi.fn(async (key: string, value: string) => void data.set(key, value));
	return { bucket: { get, put } as unknown as OverviewBucket, get, put };
}

const snapshot: OwnerHomeSnapshot = {
	overview: {
		status: 'ready',
		liveSessions: 1,
		machines: [],
		projects: [
			{
				agent: 'harness',
				state: 'active',
				liveSessions: 1,
				counts: { open: 1, in_progress: 0, blocked: 0, done: 0 },
				attention: null,
				blocked: null,
				milestone: null,
				updatedAt: NOW_ISO,
				items: [
					{
						id: 't-101',
						title: 'Ship search route',
						status: 'open',
						updatedAt: NOW_ISO,
						due: null,
						live: true,
						stale: false
					}
				]
			}
		]
	},
	agents: [
		{
			id: 'ag-1',
			name: 'Lead Agent',
			state: 'working',
			sessions: 1,
			tasks: [],
			subAgents: { sessions: 0, tasks: [] },
			itemId: 't-101',
			task: 'Reviewing PR 2652',
			machine: 'primary',
			model: 'ember',
			since: NOW_ISO,
			question: null,
			messages: [
				{
					id: 'msg-private',
					from: 'you',
					text: 'private-chat-secret-do-not-index',
					at: NOW_ISO,
					status: 'delivered'
				}
			]
		}
	],
	plans: [
		{
			id: 'p-1',
			title: 'Search Architecture Plan',
			project: 'harness',
			state: 'in-progress',
			updatedAt: NOW_ISO,
			total: 3,
			done: 2,
			steps: []
		}
	],
	reminders: [
		{
			itemId: 'r-1',
			title: 'Renew domain',
			at: NOW_ISO,
			repeats: 'Yearly',
			updatedAt: NOW_ISO
		}
	],
	scheduled: [
		{
			id: 's-1',
			title: 'Daily digest',
			at: NOW_ISO,
			agent: 'harness',
			machine: 'nuc',
			source: 'tracker',
			recurring: true,
			paused: false
		}
	],
	providers: { routines: null, quota: null }
};

test('projects approved Hub snapshot kinds with exact routes and skips private chat messages', () => {
	const entries = projectHomeSnapshotToSearchEntries(snapshot, 'owner-1', NOW_ISO);
	expect(entries.map((e) => `${e.kind}:${e.id}`)).toEqual(
		expect.arrayContaining([
			'tasks:t-101',
			'plans:p-1',
			'agents:ag-1',
			'schedules:r-1',
			'schedules:s-1',
			'settings:settings-preferences'
		])
	);
	expect(entries.find((e) => e.id === 't-101')?.route).toBe('/tasks?item=t-101');
	expect(entries.find((e) => e.id === 'p-1')?.route).toBe('/plans?item=p-1');
	expect(entries.find((e) => e.id === 'ag-1')?.route).toBe('/agents?item=ag-1');
	expect(entries.find((e) => e.id === 'r-1')?.route).toBe('/reminders?view=list&item=r-1');
	expect(entries.find((e) => e.id === 's-1')?.route).toBe('/reminders?view=jobs&item=s-1');
	expect(JSON.stringify(entries)).not.toContain('private-chat-secret-do-not-index');
});

test('projects Vault entries by name only and strips secrets', () => {
	const raw = [
		{
			id: 'v-1',
			name: 'GitHub Deploy Token',
			project: 'harness',
			secret: 'ghp_never_leak',
			url: 'https://user:pw@example.com',
			subtitle: 'hidden',
			snippet: 'hidden-note'
		} as HubSearchVaultName
	];
	const entries = projectVaultNamesToSearchEntries(raw, 'owner-1', NOW_ISO);
	expect(entries).toEqual([
		{
			id: 'v-1',
			kind: 'vault',
			title: 'GitHub Deploy Token',
			project: 'harness',
			ownerId: 'owner-1',
			route: '/vault?item=v-1',
			updatedAt: NOW_ISO
		}
	]);
});

test('enforces owner isolation before reading the Hub bucket and serves exact hits', async () => {
	const key = await homeKey('owner-1');
	const { bucket, get } = memoryBucket({
		[key]: JSON.stringify({ snapshot, receivedAt: NOW })
	});
	const index = createHubSearchIndexStore({ bucket, ownerId: 'owner-1', now: NOW });

	const deniedAnon = await serveSearch(new Request('https://hub.test/api/search?q=search'), {
		ownerId: 'owner-1',
		sessions: { resolve: async () => null },
		index,
		now: NOW
	});
	expect(deniedAnon.status).toBe(404);
	expect(deniedAnon.headers.get('cache-control')).toBe('private, no-store');
	expect(get).not.toHaveBeenCalled();

	const deniedOther = await serveSearch(new Request('https://hub.test/api/search?q=search'), {
		ownerId: 'owner-1',
		sessions: { resolve: async () => ({ actor: { id: 'other-user' }, kind: 'browser' }) },
		index,
		now: NOW
	});
	expect(deniedOther.status).toBe(404);
	expect(get).not.toHaveBeenCalled();

	const okRes = await serveSearch(new Request('https://hub.test/api/search?q=search'), {
		ownerId: 'owner-1',
		sessions: { resolve: async () => ({ actor: { id: 'owner-1' }, kind: 'browser' }) },
		index,
		now: NOW
	});
	expect(okRes.status).toBe(200);
	const body = (await okRes.json()) as { results: Array<{ id: string; route?: string }> };
	expect(body.results.map((r) => r.id)).toEqual(expect.arrayContaining(['t-101', 'p-1']));
	expect(JSON.stringify(body)).not.toContain('private-chat-secret-do-not-index');

	const otherOwnerIndex = createHubSearchIndexStore({ bucket, ownerId: 'owner-2', now: NOW });
	expect(await otherOwnerIndex.read()).toBeNull();
});

test('marks overview-only fallback snapshot as version 0 (indexBehind with latestSourceVersion: 1)', async () => {
	const { overviewKey } =
		await import('../../src/routes/api/tracker-overview/trackerOverviewCache');
	const key = await overviewKey('owner-1');
	const { bucket } = memoryBucket({
		[key]: JSON.stringify({ snapshot: snapshot.overview, receivedAt: NOW })
	});
	const index = createHubSearchIndexStore({ bucket, ownerId: 'owner-1', now: NOW });
	const res = await serveSearch(new Request('https://hub.test/api/search?q=ship'), {
		ownerId: 'owner-1',
		sessions: { resolve: async () => ({ actor: { id: 'owner-1' }, kind: 'browser' }) },
		index,
		latestSourceVersion: 1,
		now: NOW
	});
	expect(res.status).toBe(200);
	const body = (await res.json()) as { indexBehind: boolean; results: Array<{ id: string }> };
	expect(body.indexBehind).toBe(true);
	expect(body.results.map((r) => r.id)).toContain('t-101');
});
