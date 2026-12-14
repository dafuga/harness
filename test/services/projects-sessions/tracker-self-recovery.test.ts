import { expect, test, vi } from 'vitest';
import { restartTrackerService } from '../../../src/services/projects-sessions/tracker-health-service/restartTrackerService';
import { recoverTrackerHost } from '../../../src/services/projects-sessions/tracker-health-service/recoverTrackerHost';
import { loadTrackerNodeConfig } from '../../../src/services/projects-sessions/tracker-node-service/trackerNodeConfig';
import { healthConfig, trackerHealthApi } from '../../support/trackerHealthFixture';
import { cleanups, inTemp, noon } from '../../support/trackerHealthHarness';

const minute = 60_000;
const iso = (at: number) => new Date(at).toISOString();

function dispatching(lastTick: number | null, extra: Record<string, unknown> = {}) {
	return {
		node: 'fixture-hub',
		role: 'hub',
		started_at: iso(noon - 60 * minute),
		autolaunch: {
			enabled: true,
			computers: [
				{
					computer: 'fixture-hub',
					state: lastTick === noon ? 'polling' : 'error',
					last_tick_at: lastTick === null ? null : iso(lastTick),
					last_error: lastTick === noon ? null : 'dispatch tick timed out'
				}
			]
		},
		...extra
	};
}

async function recovery(root: string, status: Record<string, unknown>) {
	const api = await trackerHealthApi(status);
	cleanups.push(api.close);
	const config = loadTrackerNodeConfig(
		healthConfig(root, { apiPort: api.port, syncPort: 7999, role: 'hub' })
	);
	const clock = { now: noon };
	const restarts: number[] = [];
	const service = { restarted: true };
	const check = (url = config) =>
		recoverTrackerHost(url, {
			now: () => clock.now,
			restart: async () => {
				restarts.push(clock.now);
				return service.restarted;
			}
		});
	const notes = () =>
		api.state.requests
			.filter(({ method }) => method === 'POST')
			.map(({ path, body }) => ({ path, text: String(body.text) }));
	return { api, config, clock, restarts, service, check, notes };
}

inTemp('a node that answers and dispatches is left alone', async (root) => {
	const { check, restarts, notes } = await recovery(root, dispatching(noon));
	expect(await check()).toEqual({ ok: true, restarted: false });
	expect(await check()).toEqual({ ok: true, restarted: false });
	expect(restarts).toEqual([]);
	expect(notes()).toEqual([]);
});

inTemp(
	'two unanswered status calls restart the service, then one note records it',
	async (root) => {
		const { api, config, check, clock, restarts, notes } = await recovery(root, dispatching(noon));
		const unanswered = { ...config, apiPort: 1 };
		expect(await check(unanswered)).toMatchObject({ ok: false, restarted: false });
		clock.now += minute;
		const second = await check(unanswered);
		expect(second).toMatchObject({ ok: false, restarted: true });
		expect(second.reason).toContain('status call');
		expect(restarts).toEqual([noon + minute]);

		clock.now += minute;
		api.state.status = dispatching(clock.now, { started_at: iso(noon + minute) });
		expect(await check()).toMatchObject({ ok: true });
		await check();
		expect(notes()).toHaveLength(1);
		expect(notes()[0].path).toBe('/native/v1/items/thxahbtr5k/note');
		expect(notes()[0].text).toContain('fixture-hub self-recovery restarted the Tracker service');
		expect(notes()[0].text).toContain('2 failed checks');
	}
);

inTemp('each restart that does not help gives a slow node longer to start', async (root) => {
	const { api, config, check, clock, restarts } = await recovery(root, dispatching(noon));
	const unanswered = { ...config, apiPort: 1 };
	const minutesOfRestarts = async (minutes: number) => {
		const from = clock.now;
		const before = restarts.length;
		for (let round = 0; round < minutes; round++) {
			await check(unanswered);
			clock.now += minute;
		}
		return restarts.slice(before).map((at) => (at - from) / minute);
	};
	// Gaps of 4, 8, 16, 30 and 30 minutes: a cold start on a starved computer took over 3.
	expect(await minutesOfRestarts(91)).toEqual([1, 5, 13, 29, 59, 89]);
	// An answer ends the episode, so the next hang is restarted as quickly as the first.
	api.state.status = dispatching(clock.now);
	expect(await check()).toEqual({ ok: true, restarted: false });
	clock.now += minute;
	expect(await minutesOfRestarts(3)).toEqual([1]);
});

inTemp('one failed check between passing checks never restarts', async (root) => {
	const { config, check, restarts } = await recovery(root, dispatching(noon));
	for (let round = 0; round < 3; round++) {
		await check({ ...config, apiPort: 1 });
		await check();
	}
	expect(restarts).toEqual([]);
});

inTemp('a stalled launch dispatch restarts once, then waits 15 minutes', async (root) => {
	const { check, clock, restarts, notes } = await recovery(root, dispatching(noon - 6 * minute));
	expect((await check()).reason).toContain('launch dispatch has not completed a round-trip');
	clock.now += minute;
	expect(await check()).toMatchObject({ restarted: true });
	for (let round = 0; round < 5; round++) {
		clock.now += minute;
		expect(await check()).toMatchObject({ ok: false, restarted: false });
	}
	expect(restarts).toHaveLength(1);
	expect(notes()).toHaveLength(1);
	expect(notes()[0].text).toContain('dispatch tick timed out');
	clock.now = restarts[0] + 15 * minute;
	expect(await check()).toMatchObject({ restarted: true });
});

inTemp('a starting, held or non-dispatching node passes the dispatch check', async (root) => {
	const { api, check } = await recovery(root, {});
	const stale = noon - 60 * minute;
	for (const status of [
		dispatching(null, { started_at: iso(noon - minute) }),
		dispatching(stale, { native: { host_effects_held: true } }),
		dispatching(stale, { autolaunch: { enabled: false, computers: [] } }),
		dispatching(stale, {
			autolaunch: {
				enabled: true,
				computers: [
					{ computer: 'fixture-hub', state: 'disabled', last_tick_at: null, last_error: null }
				]
			}
		})
	]) {
		api.state.status = status;
		expect(await check()).toEqual({ ok: true, restarted: false });
	}
});

inTemp('a restart that fails is reported and tried again at the next check', async (root) => {
	const { api, config, check, service, restarts, notes } = await recovery(root, dispatching(noon));
	service.restarted = false;
	const unanswered = { ...config, apiPort: 1 };
	await check(unanswered);
	expect(await check(unanswered)).toMatchObject({ restarted: false });
	await check(unanswered);
	expect(restarts).toHaveLength(2);
	api.state.status = dispatching(noon);
	await check();
	expect(notes().map(({ text }) => text.includes('restart command failed'))).toEqual([true, true]);
});

test('the restart replaces a hung process through the host service manager', async () => {
	const calls: unknown[][] = [];
	const run =
		(code: number) =>
		async (...call: unknown[]) => {
			calls.push([call[0], call[1], call[3]]);
			return { code, stdout: '', stderr: '' };
		};
	expect(await restartTrackerService('darwin', 501, run(0))).toBe(true);
	expect(await restartTrackerService('linux', 1001, run(1))).toBe(false);
	expect(calls).toEqual([
		['/bin/launchctl', ['kickstart', '-k', 'gui/501/local.harness.tracker'], undefined],
		[
			'/usr/bin/systemctl',
			['--user', 'restart', 'harness-tracker.service'],
			{ environment: { XDG_RUNTIME_DIR: '/run/user/1001' } }
		]
	]);
	expect(
		await restartTrackerService('darwin', 501, () => Promise.reject(new Error('timed out')))
	).toBe(false);
});

inTemp('a busy computer is slow, not hung: neither limit is reached', async (root) => {
	const { api, check, restarts } = await recovery(root, dispatching(noon - 4 * minute));
	const deadlines = vi.spyOn(AbortSignal, 'timeout');
	expect(await check()).toEqual({ ok: true, restarted: false });
	// A loaded hub has taken 40 s to answer; the deadline must outlast that.
	expect(deadlines.mock.calls).toContainEqual([45_000]);
	deadlines.mockRestore();
	api.state.status = dispatching(noon - 6 * minute);
	expect((await check()).reason).toContain('360 s');
	expect(restarts).toEqual([]);
});
