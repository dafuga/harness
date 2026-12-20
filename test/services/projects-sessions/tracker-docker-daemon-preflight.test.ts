import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { withTempDir } from '../../support/temporary';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { trackerHostEffectsSchema } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostEffectsSchema';
import { trackerHostLaunch } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch';
import type { DockerDaemonProbeResult } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerDockerDaemonProbe';
import {
	dockerDaemonCapability,
	preflightTrackerCapabilities,
	type TrackerWorkerCapabilityProfile
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWorkerCapabilities';
import { primary, sampleId, sampleToken } from '../../support/trackerDispatcherFixture';
import { qaSnapshotDispatch } from '../../support/trackerCapabilityPreflightFixture';

const proofTitle = 'Run live Harness web e2e container proof on dcnuc3';
const nuc = 'dcnuc3';
const signal = () => new AbortController().signal;

const deniedProbe: DockerDaemonProbeResult = {
	state: 'denied',
	user: 'harness',
	context: 'default',
	detail: 'permission denied while trying to connect to the docker API'
};
const unreachableProbe: DockerDaemonProbeResult = {
	state: 'unreachable',
	user: 'harness',
	context: 'default',
	detail: 'Cannot connect to the Docker daemon at unix:///var/run/docker.sock'
};
const okProbe: DockerDaemonProbeResult = { state: 'ok', user: 'harness', context: 'default' };

const deniedProfile: TrackerWorkerCapabilityProfile = {
	hostCapabilities: [],
	dockerDaemonProbe: deniedProbe
};
const okProfile: TrackerWorkerCapabilityProfile = {
	hostCapabilities: [dockerDaemonCapability],
	dockerDaemonProbe: okProbe
};

test('preflight fails closed with a CoS alert naming the probe outcome and next authorized host', () => {
	const item = { id: sampleId, title: proofTitle, kind: 'task', status: 'open' as const };
	const target = {
		node: nuc,
		rung: { id: 'neon', cli: 'gemini' as const, model: 'gemini-4-neon' }
	};
	const failure = preflightTrackerCapabilities(item, target, deniedProfile);
	expect(failure?.missing).toEqual([dockerDaemonCapability]);
	expect(failure?.reason).toContain('Docker daemon access for the worker account');
	expect(failure?.alertReason).toContain('denied: client installed but the daemon denied access');
	expect(failure?.alertReason).toContain('user harness');
	expect(failure?.alertReason).toContain('Docker context default');
	expect(failure?.alertReason).toContain('code-only work on this host is unaffected');
	expect(failure?.alertReason).toContain('next authorized host');
	expect(failure?.alertReason).toContain('Do not grant Docker access or switch hosts implicitly');
	expect(preflightTrackerCapabilities(item, target, okProfile)).toBeNull();
});

test('acceptance: daemon denied on a reachable host holds the proof before launch; code-only proceeds', () =>
	withTempDir('tracker-docker-denied-', async (root) => {
		const held = qaSnapshotDispatch(root, {
			node: nuc,
			title: proofTitle,
			capabilities: deniedProfile
		});
		await held.dispatcher.request(sampleId, { source: 'manual', token: sampleToken });
		await held.scheduler.tick(signal());
		await held.scheduler.tick(signal());
		expect(held.start).not.toHaveBeenCalled();
		const snapshot = held.repo.readSnapshot(sampleId);
		expect(snapshot.runs).toHaveLength(0);
		expect(snapshot.item).toMatchObject({ status: 'blocked', launch: null });
		expect(snapshot.item?.blockedReason).toContain('Docker daemon access for the worker account');
		const alerts = Object.values(readWatchdogAlerts(held.store));
		expect(alerts).toHaveLength(1);
		expect(alerts[0]).toMatchObject({ item_id: sampleId, kind: 'cos-message', host: nuc });
		expect(alerts[0].reason).toContain('denied');

		const codeOnly = qaSnapshotDispatch(root, {
			node: nuc,
			title: 'Fix README typo',
			capabilities: deniedProfile
		});
		await codeOnly.dispatcher.request(sampleId, { source: 'manual', token: sampleToken });
		await codeOnly.scheduler.tick(signal());
		await codeOnly.scheduler.tick(signal());
		expect(codeOnly.start).toHaveBeenCalledTimes(1);
		expect(Object.values(readWatchdogAlerts(codeOnly.store))).toHaveLength(0);
	}));

test('unreachable daemon and verified access: held with a durable blocker, or launched with no alert', () =>
	withTempDir('tracker-docker-unreachable-', async (root) => {
		const unreachable = qaSnapshotDispatch(root, {
			node: nuc,
			title: proofTitle,
			capabilities: { hostCapabilities: [], dockerDaemonProbe: unreachableProbe }
		});
		await unreachable.dispatcher.request(sampleId, { source: 'manual', token: sampleToken });
		await unreachable.scheduler.tick(signal());
		expect(unreachable.start).not.toHaveBeenCalled();
		expect(unreachable.repo.readSnapshot(sampleId).item?.blockedReason).toContain(
			'Docker daemon access'
		);
		const alerts = Object.values(readWatchdogAlerts(unreachable.store));
		expect(alerts).toHaveLength(1);
		expect(alerts[0].reason).toContain('unreachable');

		const verified = qaSnapshotDispatch(root, {
			node: nuc,
			title: proofTitle,
			capabilities: okProfile
		});
		await verified.dispatcher.request(sampleId, { source: 'manual', token: sampleToken });
		await verified.scheduler.tick(signal());
		await verified.scheduler.tick(signal());
		expect(verified.start).toHaveBeenCalledTimes(1);
		expect(Object.values(readWatchdogAlerts(verified.store))).toHaveLength(0);
	}));

test('failed answer delivery leaves the durable blocker visible to CoS on read-back', () =>
	withTempDir('tracker-docker-durable-', async (root) => {
		const env = qaSnapshotDispatch(root, {
			node: nuc,
			title: proofTitle,
			capabilities: deniedProfile
		});
		await env.dispatcher.request(sampleId, { source: 'manual', token: sampleToken });
		await env.scheduler.tick(signal());
		// No session ever starts, so no answer can be delivered into one. The blocked
		// reason, cleared launch, and CoS alert were committed with the dispatch
		// decision and must stay readable from the store on later ticks.
		expect(env.start).not.toHaveBeenCalled();
		await env.scheduler.tick(signal());
		const snapshot = env.repo.readSnapshot(sampleId);
		expect(snapshot.item).toMatchObject({ status: 'blocked', launch: null });
		expect(snapshot.item?.blockedReason).toContain('preflight missing capability');
		const alerts = Object.values(readWatchdogAlerts(env.store));
		expect(alerts).toHaveLength(1);
		expect(alerts[0]).toMatchObject({ item_id: sampleId, kind: 'cos-message', host: nuc });
		expect(alerts[0].reason).toContain('Proof is held before launch');
	}));

test('trackerHostLaunch probe verdict wins over a static capability claim', () =>
	withTempDir('tracker-docker-wiring-', async (root) => {
		const env = qaSnapshotDispatch(root, { title: proofTitle });
		const driverPath = join(root, 'driver.sh');
		writeFileSync(driverPath, '#!/bin/sh\nexit 0\n', { mode: 0o700 });
		const parsed = trackerHostEffectsSchema.parse({
			mode: 'active',
			checkpoint: 'docker-preflight-test',
			launch: {
				driver: driverPath,
				repositories: { harness: { repo: root, platform: 'linux' } },
				capabilities: { hostCapabilities: [dockerDaemonCapability] }
			}
		});
		if (parsed.mode !== 'active' || !parsed.launch) throw new Error('expected active launch');
		const item = { id: sampleId, title: proofTitle, kind: 'task', status: 'open' as const };
		const codeItem = {
			id: sampleId,
			title: 'Fix README typo',
			kind: 'task',
			status: 'open' as const
		};
		const rung = { id: 'neon', cli: 'gemini' as const, model: 'gemini-4-neon' };
		const denied = trackerHostLaunch(env.store, parsed.launch, {
			dockerProbe: () => deniedProbe
		}).policy.preflightCapabilities;
		expect(denied?.(item, { node: nuc, rung })?.missing).toEqual([dockerDaemonCapability]);
		expect(denied?.(item, { node: nuc, rung })?.alertReason).toContain('user harness');
		expect(denied?.(codeItem, { node: nuc, rung })).toBeNull();
		const verified = trackerHostLaunch(env.store, parsed.launch, {
			dockerProbe: () => okProbe
		}).policy.preflightCapabilities;
		expect(verified?.(item, { node: nuc, rung })).toBeNull();
		expect(primary).toBe('daniel-primary-mbp');
	}));

test('trackerHostLaunch refreshes an async docker probe without blocking preflight or capacity', () =>
	withTempDir('tracker-docker-async-wiring-', async (root) => {
		const env = qaSnapshotDispatch(root, { title: proofTitle });
		const driverPath = join(root, 'driver.js');
		writeFileSync(
			driverPath,
			`#!${process.execPath}\nrequire('node:fs').readFileSync(0, 'utf8');process.stdout.write('[]');\n`,
			{ mode: 0o700 }
		);
		const parsed = trackerHostEffectsSchema.parse({
			mode: 'active',
			checkpoint: 'docker-preflight-async-test',
			launch: {
				driver: driverPath,
				repositories: { harness: { repo: root, platform: 'linux' } },
				capabilities: { hostCapabilities: [dockerDaemonCapability] }
			}
		});
		if (parsed.mode !== 'active' || !parsed.launch) throw new Error('expected active launch');
		const item = { id: sampleId, title: proofTitle, kind: 'task', status: 'open' as const };
		const rung = { id: 'neon', cli: 'gemini' as const, model: 'gemini-4-neon' };
		const host = trackerHostLaunch(env.store, parsed.launch, {
			dockerProbe: async () => okProbe
		});
		expect(host.policy.preflightCapabilities?.(item, { node: nuc, rung })?.missing).toEqual([
			dockerDaemonCapability
		]);
		await host.runner.refresh?.(signal(), []);
		expect(host.policy.preflightCapabilities?.(item, { node: nuc, rung })).toBeNull();
		expect(host.runner.capacity?.().capabilities?.dockerDaemon).toBe(true);
	}));
