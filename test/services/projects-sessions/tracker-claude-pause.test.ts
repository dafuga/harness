import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, test, vi } from 'vitest';
import { nativeTrackerArgs } from '../../../src/commands/projects-sessions/tracker-command/nativeTrackerRequest';
import { TrackerSyncAuthService } from '../../../src/services/networking-security/TrackerSyncAuthService';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { trackerClaudePause } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerProviderHolds';
import { trackerAllowanceOrder } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerProviderPreference';
import { quotaHost } from '../../support/trackerQuotaPauseFixture';
import { fixtureSecret, wire } from '../../support/trackerDispatchQueueFixture';
import { withTempDir } from '../../support/temporary';

const start = Date.parse('2026-12-10T12:00:00Z');
const until = '2026-12-13T21:00:00.000Z';

test('pause claude and resume claude parse as native autolaunch commands', () => {
	const request = (...args: string[]) => nativeTrackerArgs(['autolaunch', ...args]).request;
	expect(request('pause', 'claude', '--until', until)).toEqual({
		method: 'POST',
		path: '/autolaunch/pause',
		body: { provider: 'claude', until }
	});
	expect(request('resume', 'claude')).toEqual({
		method: 'POST',
		path: '/autolaunch/resume',
		body: { provider: 'claude' }
	});
	expect(() => request('pause', 'claude')).toThrow('usage');
	expect(() => request('resume', 'claude', '--until', until)).toThrow('usage');
});

test('pausing Claude holds Claude starts, leaves Codex running, and clears on resume or expiry', () =>
	withTempDir('hnt-claude-pause-', async (root) => {
		const host = quotaHost(root);
		host.clock.now = start;
		try {
			for (const body of [
				{ provider: 'claude' },
				{ provider: 'claude', until: '2026-12-10T11:00:00Z' },
				{ provider: 'gemini', until }
			])
				expect((await host.api('POST', '/autolaunch/pause', body)).status).toBe(400);

			const paused = await host.api('POST', '/autolaunch/pause', { provider: 'claude', until });
			expect(paused.status).toBe(200);
			expect(paused.body).toMatchObject({
				claude_paused: true,
				claude_paused_until: until
			});
			expect((await host.api('GET', '/autolaunch')).body).toMatchObject({
				claude_paused: true,
				claude_paused_until: until
			});
			expect(trackerAllowanceOrder(host.runtime.store, start, false).claude).toBe(false);

			host.queue('claude0001', { model: 'sonnet' });
			host.queue('codex00002', { model: 'gpt-6.2-sol' });
			await host.tick();
			await host.tick();
			expect(host.runs()).toEqual([{ item_id: 'codex00002', cli: 'codex', state: 'running' }]);

			const resumed = await host.api('POST', '/autolaunch/resume', { provider: 'claude' });
			expect(resumed.status).toBe(200);
			expect(resumed.body).toMatchObject({
				claude_paused: false,
				claude_paused_until: null
			});
			await host.tick();
			expect(host.runs()).toHaveLength(2);

			// Pausing again expires automatically once the clock reaches until.
			await host.api('POST', '/autolaunch/pause', { provider: 'claude', until });
			host.queue('claude0003', { model: 'opus' });
			await host.tick();
			expect(host.runs()).toHaveLength(2);
			host.clock.now = Date.parse(until);
			expect((await host.api('GET', '/autolaunch')).body).toMatchObject({
				claude_paused: false,
				claude_paused_until: null
			});
			await host.tick();
			expect(host.runs()).toHaveLength(3);
		} finally {
			host.database.close();
		}
	}));

test('a hub Claude pause and resume reach a spoke over its hub link', async () => {
	let clock = start;
	const databases = [new DatabaseSync(':memory:'), new DatabaseSync(':memory:')];
	const hub = new TrackerNativeRuntimeService(databases[0], {
		node: 'hub',
		role: 'hub',
		now: () => clock,
		storage: { databaseId: () => 'fixture-hub' },
		syncResponder: { auth: new TrackerSyncAuthService(fixtureSecret), now: () => clock }
	});
	const direct = wire(hub.sync!);
	const spoke = new TrackerNativeRuntimeService(databases[1], {
		node: 'alpha',
		role: 'spoke',
		now: () => clock,
		storage: { databaseId: () => 'fixture-alpha' },
		links: [
			{
				secret: fixtureSecret,
				pullWaitSeconds: 0,
				transport: async (request) => {
					await delay(5);
					return direct(request);
				}
			}
		]
	});
	const lifetime = new AbortController();
	const links = spoke.runLinks(lifetime.signal);
	try {
		for (const [paused, expected] of [
			[true, { claude_paused: true, claude_paused_until: until }],
			[false, { claude_paused: false, claude_paused_until: null }]
		] as const) {
			clock += 1000;
			hub.admin.pauseProvider({ provider: 'claude', ...(paused && { until }) }, paused);
			await vi.waitFor(() => expect(trackerClaudePause(spoke.store, clock)).toEqual(expected), {
				timeout: 4000,
				interval: 20
			});
		}
	} finally {
		lifetime.abort();
		await links;
		for (const database of databases) database.close();
	}
});
