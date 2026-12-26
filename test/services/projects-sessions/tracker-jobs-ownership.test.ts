import { receiptLookup } from '../../support/trackerLandingAuthority';
import { trackerAreaCommands } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerAreaCommands';
import { expect, test, vi } from 'vitest';
import { TrackerSupervisorService } from '../../../src/services/projects-sessions/TrackerSupervisorService';
import { trackerNodeApi } from '../../../src/services/projects-sessions/tracker-node-service/trackerNodeListeners';
import * as leases from '../../../src/services/projects-sessions/tracker-node-service/trackerJobsLease';
import { withTempDir } from '../../support/temporary';
import {
	primaryConfigLoader,
	primaryJobsFixture,
	primaryJobsTelemetryFixture,
	racingProcesses
} from '../../support/trackerPrimaryJobs';
import * as fixtures from '../../support/trackerJobsAuthority';
const { synced, node, secret, raceJobs } = fixtures;

test('MOCK primary processes race, lose renewal, catch up and transfer individual jobs', async () => {
	const { f, hub, data, process, a, b, refresh } = await racingProcesses();
	try {
		const results = await Promise.all([refresh(a), refresh(b)]);
		expect(results.filter(Boolean)).toHaveLength(1);
		const first = results[0]!;
		expect(first.grants.get('starts')).toBe(1);
		const record = leases.recordTrackerStart(data.runtime, hub.link, a.owner, first);
		expect(await record('task', 'attempt', data.signal)).toBe(true);
		expect(await record('task', 'attempt', data.signal)).toBe(false);
		f.at(f.now() + 10000);
		// A primary push races the supervisor, before the reply arrives.
		hub.state.max = 1;
		// The in-flight long poll has not returned. Only an explicit wake can advance the cursor.
		const wake = vi.fn(() => data.runtime.store.writeMeta({ pull_cursor: '1' }));
		Object.assign(hub.link, { interruptPull: wake });
		expect(await refresh(a)).toBe(first);
		expect(wake).toHaveBeenCalledOnce();
		expect(await record('task', 'after-push', data.signal)).toBe(true);
		fixtures.slowRenewal(hub);
		expect(await refresh(a), 'single renewal timeout then slow reply').toBe(first);
		const reset = Object.assign(new Error('interrupted connection'), { code: 'ECONNRESET' });
		hub.link.transport.mockRejectedValueOnce(reset);
		expect(await refresh(a), 'transient connection reset').toBe(first);
		hub.disabled.add('starts');
		const partial = (await refresh(a))!;
		expect(first.valid()).toBe(false);
		expect(await record('task', 'stale', data.signal)).toBe(false);
		expect(partial.grants.has('starts')).toBe(false);
		expect(partial.grants.has('backup')).toBe(true);
		hub.state.loseReply = true;
		expect(await refresh(a)).toBeUndefined();
		expect(partial.valid()).toBe(false);
		hub.state.loseReply = false;
		expect(await refresh(b)).toBeUndefined();
		f.at(f.now() + 30001);
		hub.state.max = 2;
		expect(await refresh(b)).toBeUndefined();
		data.runtime.store.writeMeta({ pull_cursor: '2' });
		hub.disabled.clear();
		const restart = process();
		expect(await refresh(restart)).toBeUndefined();
		await refresh(restart);
		const resumed = (await refresh(restart))!;
		expect(resumed.grants.get('starts')).toBe(2);
		hub.state.online = false;
		expect(await refresh(restart)).toBeUndefined();
		expect(resumed.valid()).toBe(false);
		expect(data.runtime.spokeStatus()).toMatchObject({ connected: true });
	} finally {
		await data.close();
	}
});

test('MOCK the native supervisor fences late writes and API requests without stopping sync', async () => {
	const { f, hub, data, stop, errors, jobs } = await primaryJobsFixture();
	const service = new TrackerSupervisorService(data.runtime, { jobs });
	const api = (path: string) =>
		trackerNodeApi(new Request('http://mock.test' + path), data.runtime, service, 'fixture');
	f.service.enqueue({ kind: 'autolaunch', key: 'summary', payload: {} });
	const running = jobs.run(stop.signal);
	try {
		await expect.poll(() => f.effects.length).toBe(1);
		expect(errors).not.toHaveBeenCalled();
		expect(jobs.current('/coordination/claim')).toBeDefined();
		const lookup = () => trackerNodeApi(receiptLookup(), data.runtime, service, 'fixture');
		expect(await (await lookup()).json()).toMatchObject({
			allowed: true,
			reason: 'remote receipt lookup'
		});
		expect((await api('/health')).status).toBe(200);
		expect(await (await api('/status')).json()).toMatchObject({
			role: 'spoke',
			autolaunch: { enabled: true },
			native: { notification_tick: true }
		});
		const polling = { computer: node, state: 'polling', last_tick_at: expect.any(String) };
		expect(await (await api('/autolaunch')).json()).toMatchObject({
			enabled: true,
			computers: expect.arrayContaining([expect.objectContaining(polling)])
		});
		const old = jobs.current('/items')!.store;
		await raceJobs(hub, data);
		expect((await api('/quota-usage')).status).toBe(200);
		expect(jobs.current('/coordination/claim')?.store).toBe(old);
		const write = old.database.prepare('INSERT INTO meta(k,v) VALUES (?,?)');
		f.at(f.now() + 30000);
		expect(service.status().autolaunch.enabled).toBe(false);
		expect(() => write.run('stale', '1')).toThrow(/lease lost/);
		expect((await lookup()).status).toBe(503);
		expect((await api('/backup/now')).status).toBe(503);
		expect(data.runtime.store.getMeta('stale')).toBeNull();
		expect(data.runtime.spokeStatus()).toMatchObject({ connected: true });
	} finally {
		stop.abort();
		await running;
		await data.close();
	}
}, 15000);

test('only explicit active primary spoke configuration can construct job ports', () =>
	withTempDir('jobs-', (root) => {
		const load = primaryConfigLoader(root);
		expect(() => load({ node: 'dcnuc3' })).toThrow(/primary Mac/);
		expect(() => load({ upstream: { url: 'https://fixture.invalid' } })).toThrow(/node-scoped/);
		expect(load().jobs).toBe(false);
		const launch = {
			driver: '/fixture',
			repositories: { Harness: { repo: root, platform: 'macos' } }
		};
		const active = load({ hostEffects: { mode: 'active', checkpoint: 'fixture', launch } });
		expect(active.role).toBe('spoke');
		expect(active.syncResponder).toBeUndefined();
		expect(active.links).toHaveLength(1);
		expect(load({ jobs: ['backup'] }).requestedJobs).toEqual(['backup']);
		expect(() => load({ jobs: ['unknown'] })).toThrow();
		if (!active.jobs) throw new Error('Missing jobs');
		expect(active.jobs(() => false).backup).toBeUndefined();
		expect(active.jobs(() => true).backup).toBeDefined();
		expect(active.jobs((job) => job === 'claims').hostEffects?.launch).toBeUndefined();
		expect(active.jobs((job) => job === 'starts').hostEffects?.launch).toMatchObject(launch);
	}));

test('MOCK fenced starts consult the remote claim owner and hold on loss of authority', () =>
	withTempDir('split-', async (root) => {
		const data = await synced(Date.now);
		try {
			const transport = vi.fn(async () => ({
				allowed: false,
				recorded: false,
				reason: 'waiting for nuc',
				warnings: []
			}));
			const { inspect } = trackerAreaCommands(data.runtime.store, {
				node,
				role: 'hub',
				ownsJob: (job) => job === 'starts',
				fleetLinks: [{ secret, nodeScoped: true, transport }],
				hostEffects: {
					launch: {
						driver: '/fixture',
						repositories: { Harness: { repo: root, platform: 'macos' } }
					}
				}
			});
			const ask = () =>
				inspect(
					{ id: 'mac', project: 'Harness', title: 'work', notes: 'Areas: src/a' },
					{ token: 'manual:fixture', attempt: 1 }
				);
			expect(await ask()).toMatchObject({ allowed: false, reason: 'waiting for nuc' });
			transport.mockRejectedValueOnce(new Error('offline'));
			expect(await ask()).toMatchObject({ allowed: false, recorded: false });
		} finally {
			await data.close();
		}
	}));

test('MOCK six successive cursor races still renew before expiry', async () => {
	const { a, data, hub, refresh } = await racingProcesses();
	const term = (await refresh(a))!;
	const counts = vi.spyOn(data.runtime.store, 'countOpsSince');
	const send = hub.link.transport.getMockImplementation()!;
	hub.link.transport.mockImplementation(async (req) => {
		if (JSON.parse(req.body!).job === 'starts' && hub.state.max < 6)
			data.runtime.store.writeMeta({ pull_cursor: String(++hub.state.max) });
		return send(req);
	});
	try {
		expect((await refresh(a))?.grants.has('starts')).toBe(true);
		expect(term.valid()).toBe(true);
		expect(counts).not.toHaveBeenCalled();
	} finally {
		await data.close();
	}
});

test('MOCK primary spoke skips disabled telemetry while jobs own the hub lease', async () => {
	const { f, hub, db, jobs, service, stop, reported } = primaryJobsTelemetryFixture();
	const running = service.run(stop.signal);
	try {
		const isPolling = (s: (typeof reported)[number]) =>
			s.runner?.enabled === true && Boolean(s.runner.last_tick_at);
		await expect.poll(() => jobs.current('/autolaunch'), { timeout: 13_000 }).toBeDefined();
		await expect.poll(() => reported.some(isPolling), { timeout: 8000 }).toBe(true);
		expect(service.status().autolaunch.computers).toEqual(
			expect.arrayContaining([expect.objectContaining({ computer: 'dcnuc3', state: 'polling' })])
		);
		const afterStart = reported.length;
		db.exec(
			"INSERT INTO runs(item_id, rung, cli, model, state, queued_at) VALUES ('item1', 'r', 'c', 'm', 'running', 1)"
		);
		await expect.poll(() => reported.length, { timeout: 8000 }).toBeGreaterThan(afterStart);
		await new Promise((resolve) => setTimeout(resolve, 60));
		expect(reported.slice(afterStart).every(isPolling)).toBe(true);
		hub.state.online = false;
		f.at(f.now() + 65_000);
		await expect.poll(() => jobs.current('/autolaunch')).toBeUndefined();
		await expect.poll(() => reported.at(-1)?.runner?.enabled).toBe(false);
	} finally {
		stop.abort();
		await running;
		db.close();
	}
}, 30000);
