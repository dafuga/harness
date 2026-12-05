import { expect, test, vi } from 'vitest';
import { nativeTrackerArgs } from '../../../src/commands/projects-sessions/tracker-command/nativeTrackerRequest';
import { trackerHubDuePolicy } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerAutolaunchAdmin';
import { trackerContextHandoffs } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerContextHandoff';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { trackerProviderHold } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerProviderHolds';
import {
	allowance,
	allowanceEnd,
	named,
	runningScan,
	seedRunningRun,
	sol,
	startedRuns,
	terra,
	withCreditsHost
} from '../../support/trackerCodexCreditsFixture';

const allow = '/autolaunch/allow-credits';
const credits =
	'../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCodexCredits';
const floorAlert = 'codex:credits-floor';
const { signal } = new AbortController();

test('at 100% weekly an allowance lets a Terra launch proceed and still refuses Sol', () =>
	withCreditsHost(async (host) => {
		await host.read('20648.47');
		host.queue('terra00001', named(terra));
		await host.tick();
		expect(startedRuns(host.database)).toEqual([]);

		expect((await host.api('POST', allow, allowance)).status).toBe(200);
		host.queue('sol0000002', named(sol));
		await host.tick();
		await host.tick();

		expect(startedRuns(host.database)).toEqual([
			{ item_id: 'terra00001', cli: 'codex', model: terra }
		]);
		const { store } = host.runtime;
		expect(trackerProviderHold(store, 'codex', host.clock.now, terra)).toBeNull();
		for (const model of [sol, 'gpt-6.2-terra', undefined])
			expect(trackerProviderHold(store, 'codex', host.clock.now, model)).toContain(
				'codex quota exhausted'
			);
	}));

test('a balance under the floor refuses the Terra launch and alerts Chief of Staff once', () =>
	withCreditsHost(async (host) => {
		await host.api('POST', allow, allowance);
		await host.read('1000.00');
		expect(readWatchdogAlerts(host.runtime.store)[floorAlert]).toBeUndefined();

		await host.read('999.99');
		host.queue('terra00001', named(terra));
		await host.tick();

		expect(startedRuns(host.database)).toEqual([]);
		expect(trackerProviderHold(host.runtime.store, 'codex', host.clock.now, terra)).toContain(
			'999.99 is under the 1000 floor'
		);
		const alert = readWatchdogAlerts(host.runtime.store)[floorAlert];
		expect(alert).toMatchObject({ kind: 'codex-credits-floor' });
		host.clock.now += 60_000;
		await host.read('998.00');
		expect(readWatchdogAlerts(host.runtime.store)[floorAlert]).toEqual(alert);
	}));

test('an unknown balance, an expired allowance and a cancelled one all refuse Terra', () =>
	withCreditsHost(async (host) => {
		const held = () => trackerProviderHold(host.runtime.store, 'codex', host.clock.now, terra);
		await host.read('20648.47');
		await host.api('POST', allow, allowance);
		expect(held()).toBeNull();
		expect((await host.api('POST', allow, { provider: 'codex', model: null })).status).toBe(200);
		expect(held()).toContain('codex quota exhausted');

		host.clock.now += 1;
		await host.api('POST', allow, allowance);
		host.clock.now += 16 * 60_000;
		await host.read('');
		expect(held()).toContain('credit balance is unknown');
		host.clock.now = Date.parse(allowanceEnd);
		await host.read('20000.00');
		expect(held()).toBe('codex quota exhausted on daniel-primary-mbp');
	}));

test('status shows the allowance and the current credit balance', () =>
	withCreditsHost(async (host) => {
		await host.read('20648.47');
		expect((await host.api('GET', '/autolaunch')).body.codex_credits).toMatchObject({
			allowance: null,
			balance: '20648.47'
		});
		await host.api('POST', allow, allowance);
		expect((await host.api('GET', '/autolaunch')).body.codex_credits).toMatchObject({
			allowance: { model: terra, until: allowanceEnd, floor: 1000 },
			balance: '20648.47',
			covering: true
		});
	}));

test('only a Codex model, a future end and a floor make an allowance', () =>
	withCreditsHost(async (host) => {
		for (const bad of [
			{ model: 'claude-sonnet-5-5' },
			{ model: 'not-a-model' },
			{ until: '2026-11-25T11:00:00.000Z' },
			{ until: undefined },
			{ floor: -1 },
			{ floor: undefined },
			{ provider: 'claude' }
		])
			expect((await host.api('POST', allow, { ...allowance, ...bad })).status).toBe(400);
		expect((await host.api('GET', '/autolaunch')).body.codex_credits.allowance).toBeNull();
		const short = await host.api('POST', allow, { ...allowance, model: 'terra' });
		expect(short.body.codex_credits.allowance.model).toBe(terra);
	}));

test('the watchdog keeps a covered Terra session and stops it once under the floor', () =>
	withCreditsHost(async (host) => {
		seedRunningRun(host, terra);
		await host.api('POST', allow, allowance);
		await host.read('20648.47');
		const nudge = vi.fn(async (_input: { message: string }) => true);
		const tmux = { scan: async () => [], nudge, send: async () => true, close: async () => true };

		await trackerContextHandoffs(host.runtime.store, tmux, runningScan(host), signal);
		expect(nudge).not.toHaveBeenCalled();

		await host.read('900.00');
		await trackerContextHandoffs(host.runtime.store, tmux, runningScan(host), signal);
		expect(nudge.mock.calls[0]?.[0].message).toContain('Codex quota reached 100%');
	}));

test('the watchdog still stops a Sol session while only Terra is allowed', () =>
	withCreditsHost(async (host) => {
		seedRunningRun(host, sol);
		await host.api('POST', allow, allowance);
		await host.read('20648.47');
		const nudge = vi.fn(async (_input: { message: string }) => true);
		const tmux = { scan: async () => [], nudge, send: async () => true, close: async () => true };

		await trackerContextHandoffs(host.runtime.store, tmux, runningScan(host), signal);

		expect(nudge).toHaveBeenCalledTimes(1);
	}));

test('expected credit drops stay quiet only while the allowance covers them', () =>
	withCreditsHost(async (host) => {
		const drop = () => readWatchdogAlerts(host.runtime.store)['codex:credits-drop'];
		await host.api('POST', allow, allowance);
		await host.read('20648.47');
		await host.read('20600.00');
		expect(drop()).toBeUndefined();
		await host.api('POST', allow, { provider: 'codex', model: null });
		await host.read('20500.00');
		expect(drop()?.reason).toContain('20600.00 -> 20500.00');
	}));

test('a computer without its own reading takes the allowance and balance from the hub', () =>
	withCreditsHost(async (hub) => {
		await hub.read('20648.47');
		await hub.api('POST', allow, allowance);
		const policy = trackerHubDuePolicy(hub.runtime.store, () => hub.clock.now)();
		await withCreditsHost(async (spoke) => {
			const { observeTrackerCodexCredits } = await import(/* @vite-ignore */ credits);
			observeTrackerCodexCredits(spoke.runtime.store, policy);
			const status = (await spoke.api('GET', '/autolaunch')).body.codex_credits;
			expect(status).toMatchObject({ allowance: { model: terra }, balance: '20648.47' });
			expect(status.covering).toBe(true);
			const held = (model: string) =>
				trackerProviderHold(spoke.runtime.store, 'codex', spoke.clock.now, model);
			expect(held(terra)).toBeNull();
			expect(held(sol)).toContain('codex quota exhausted');
		});
	}));

test('allow-credits is a native command', () => {
	const request = (...args: string[]) =>
		nativeTrackerArgs(['autolaunch', 'allow-credits', ...args]).request;
	const flags = ['--model', terra, '--until', allowanceEnd, '--floor', '1000'];
	expect(request('codex', ...flags)).toEqual({ method: 'POST', path: allow, body: allowance });
	expect(request('codex', 'off')).toEqual({
		method: 'POST',
		path: allow,
		body: { provider: 'codex', model: null }
	});
	expect(() => request('codex', '--model', terra)).toThrow(
		'usage: tracker autolaunch allow-credits'
	);
	expect(() => request('claude', ...flags)).toThrow('usage: tracker autolaunch allow-credits');
});
