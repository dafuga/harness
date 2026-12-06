import { EventEmitter } from 'node:events';
import { connect } from 'node:net';
import { test, vi } from 'vitest';
import { trackerHealthStatusChecks } from '../../src/services/projects-sessions/tracker-health-service/trackerHealthStatusChecks';
import type { TrackerNodeConfig } from '../../src/services/projects-sessions/tracker-node-service/trackerNodeConfig.types';
import type { TrackerHealthStatus } from '../../src/services/projects-sessions/TrackerHealthService.types';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const unitId = 'service.projects-sessions-tracker-health-service-tracker-health-status-checks';
const now = Date.parse('2026-01-01T12:00:00Z');
const common = {
	version: 1,
	database: '/db',
	apiPort: 7001,
	legacyFenceFile: '/f',
	syncSecretFile: '/s'
};
const spoke = {
	...common,
	node: 'mac',
	role: 'spoke',
	upstream: { url: 'https://hub.example.com' }
} as TrackerNodeConfig;
const hub = { ...common, node: 'box', role: 'hub', syncPort: 7100 } as TrackerNodeConfig;
const fake = vi.hoisted(() => ({ event: 'connect', destroy: vi.fn() }));

vi.mock('node:net', () => ({
	connect: vi.fn(() => {
		const socket = new EventEmitter();
		Object.assign(socket, { destroy: fake.destroy });
		void Promise.resolve().then(() => socket.emit(fake.event));
		return socket;
	})
}));

const run = async (
	config: TrackerNodeConfig,
	status: TrackerHealthStatus,
	state: Parameters<typeof trackerHealthStatusChecks>[2]['state'] = { checks: {} }
) => {
	const input = { config, status, now, state };
	return { input, output: await trackerHealthStatusChecks(config, status, { now, state }) };
};
const check = (name: string, ok: boolean, severity: 'fail' | 'info', detail: string) => ({
	name,
	ok,
	severity,
	detail
});
function record(state: string, cases: { input: unknown; output: unknown }[]) {
	recordExampleCases(
		{
			unitId,
			symbol: 'trackerHealthStatusChecks',
			evidence: 'examples-cases',
			state,
			file: `${state}.json`
		},
		cases.map((item, i) => ({ name: `case ${i + 1}`, ...item }))
	);
}

test('A spoke with a live hub link has one passing hub_link check', async () => {
	const c = await run(spoke, { sync: { connected: true, pending_push: 3 } });
	expect(c.output).toEqual([
		check('hub_link', true, 'fail', 'hub link ok, 3 change(s) waiting to be sent')
	]);
	record('spoke-connected-reports-hub-link-ok', [c]);
});

test('A spoke not connected now is ok if it pulled within the last hour', async () => {
	const recent = await run(spoke, {
		sync: { connected: false, lastPullOk: '2026-01-01T11:30:00Z' }
	});
	const boundary = await run(spoke, {
		sync: { connected: false, lastPullOk: '2026-01-01T11:00:00Z' }
	});
	expect(recent.output).toEqual([
		check('hub_link', true, 'fail', 'hub link ok, 0 change(s) waiting to be sent')
	]);
	expect(boundary.output[0].ok).toBe(false);
	record('spoke-recent-pull-counts-as-linked', [recent, boundary]);
});

test('A spoke with no recent pull fails with the last time shown', async () => {
	const stale = await run(spoke, {
		sync: { connected: false, lastPullOk: '2026-01-01T09:00:00Z', pending_push: 2 }
	});
	const never = await run(spoke, {});
	expect(stale.output).toEqual([
		check(
			'hub_link',
			false,
			'fail',
			'no successful hub sync in the last hour (last 2026-01-01T09:00:00Z), 2 change(s) waiting to be sent'
		)
	]);
	expect(never.output[0].detail).toBe(
		'no successful hub sync in the last hour (last never), 0 change(s) waiting to be sent'
	);
	record('spoke-stale-or-never-synced-fails', [stale, never]);
});

test('A hub whose sync hub is configured and port accepts connections passes sync_listener', async () => {
	fake.event = 'connect';
	vi.clearAllMocks();
	const c = await run(hub, { sync: { hub: 'configured' } });
	expect(connect).toHaveBeenCalledOnce();
	expect(connect).toHaveBeenCalledWith({ host: '127.0.0.1', port: 7100, timeout: 3000 });
	expect(fake.destroy).toHaveBeenCalledOnce();
	expect(c.output[0]).toEqual(check('sync_listener', true, 'fail', 'listening on 7100'));
	record('hub-listener-ok-when-configured-and-port-opens', [c]);
});

test('A hub fails sync_listener when the port times out, errors, or the hub is not configured', async () => {
	const cases = [];
	for (const event of ['timeout', 'error']) {
		fake.event = event;
		vi.clearAllMocks();
		const c = await run(hub, { sync: { hub: 'configured' } });
		expect(c.output[0]).toEqual(
			check('sync_listener', false, 'fail', 'sync hub is not listening on 7100')
		);
		cases.push({ input: { ...c.input, emitted: event }, output: c.output });
	}
	vi.clearAllMocks();
	const off = await run(hub, { sync: { hub: 'off' } });
	expect(off.output[0]).toEqual(
		check('sync_listener', false, 'fail', 'sync hub is not listening on 7100')
	);
	expect(connect).not.toHaveBeenCalled();
	cases.push(off);
	record('hub-listener-fails-on-timeout-error-or-unconfigured', cases);
});

test('Peers seen in the last 24 hours are listed; none gives an info failure', async () => {
	fake.event = 'connect';
	const recent = await run(hub, {
		sync: {
			hub: 'configured',
			peers_last_seen: { macbook: '2026-01-01T11:00:00Z', old: '2025-12-01T00:00:00Z' }
		}
	});
	const empty = await run(hub, { sync: { hub: 'configured' } });
	expect(recent.output[1]).toEqual(check('peers', true, 'info', 'macbook seen in the last 24 h'));
	expect(empty.output[1]).toEqual(check('peers', false, 'info', 'no computer has synced in 24 h'));
	record('hub-peers-check-is-informational', [recent, empty]);
});

test('A hub returns listener, peers, webhook (and paused) then backup checks', async () => {
	fake.event = 'connect';
	const status: TrackerHealthStatus = {
		sync: { hub: 'configured' },
		webhook: {
			sender: true,
			configured: true,
			stuck: 2,
			outbox: { failed: 5 },
			routes: [{ name: 'slack', ready: false }],
			paused: true
		},
		backup: { enabled: true, stale: true, file_error: 'disk full' }
	};
	const c = await run(hub, status, { checks: {}, webhook_failed: 3 });
	expect(c.output.map(({ name }) => name)).toEqual([
		'sync_listener',
		'peers',
		'webhook',
		'webhook_paused',
		'backup'
	]);
	expect(c.output[2]).toEqual(
		check(
			'webhook',
			false,
			'fail',
			'2 event(s) failing for over 60 min; 2 event(s) given up since the last check; route(s) not ready: slack'
		)
	);
	expect(c.output[3]).toEqual(
		check('webhook_paused', false, 'info', 'webhook is paused; Chief of Staff events are held')
	);
	expect(c.output[4]).toEqual(check('backup', false, 'fail', 'backup stale: disk full'));
	record('hub-appends-webhook-and-backup-checks-in-order', [c]);
});

test('Disabled webhook and backups are informational', async () => {
	fake.event = 'connect';
	const c = await run(hub, { sync: { hub: 'configured' } });
	expect(c.output.slice(-2)).toEqual([
		check('webhook', false, 'info', 'webhook sender is not enabled'),
		check('backup', false, 'info', 'native backups are not enabled, so they are not checked')
	]);
	record('hub-with-webhook-and-backup-off-reports-info-checks', [c]);
});
