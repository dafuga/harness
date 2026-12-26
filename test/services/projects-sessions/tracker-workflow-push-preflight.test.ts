import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { withTempDir } from '../../support/temporary';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { trackerHostEffectsSchema } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostEffectsSchema';
import { trackerHostLaunch } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch';
import {
	githubWorkflowPushCapability,
	preflightTrackerCapabilities,
	type TrackerWorkerCapabilityProfile
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWorkerCapabilities';
import type { WorkflowPushProbeResult } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWorkflowPushProbe';
import { sampleId, sampleToken } from '../../support/trackerDispatcherFixture';
import { qaSnapshotDispatch } from '../../support/trackerCapabilityPreflightFixture';

const workflowTitle = 'GitHub checks: a new push replaces the outdated run';
const workflowNotes = 'Update .github/workflows/harness-verify.yml concurrency cancel-in-progress.';
const sourceOnlyTitle = 'Fix src/workflows/verification-evidence/runVerify.ts';
const nuc = 'dcnuc3';
const signal = () => new AbortController().signal;

const appDeniedProfile: TrackerWorkerCapabilityProfile = {
	hostCapabilities: [],
	workflowPushAuth: {
		repo: 'dafuga/harness',
		identity: 'harness-dcnuc3[bot]',
		state: 'denied',
		source: 'github-app',
		detail: 'GitHub App push identity lacks verified workflows:write authorization'
	}
};

const unknownProfile: TrackerWorkerCapabilityProfile = {
	hostCapabilities: [],
	workflowPushAuth: {
		repo: 'dafuga/harness',
		identity: 'unknown',
		state: 'unknown',
		source: 'unverified',
		detail: 'workflow-file push authorization is unknown for this repository and push identity'
	}
};

const authorizedProfile: TrackerWorkerCapabilityProfile = {
	hostCapabilities: [githubWorkflowPushCapability],
	workflowPushAuth: {
		repo: 'dafuga/harness',
		identity: 'dafuga',
		state: 'authorized',
		source: 'trusted-metadata'
	}
};

test('preflight fails closed with an actionable CoS alert for dcnuc3 App-denied and unknown cases', () => {
	const item = {
		id: sampleId,
		title: workflowTitle,
		notes: workflowNotes,
		kind: 'task',
		status: 'open' as const
	};
	const target = {
		node: nuc,
		rung: { id: 'neon', cli: 'gemini' as const, model: 'gemini-4-neon' }
	};
	const denied = preflightTrackerCapabilities(item, target, appDeniedProfile);
	expect(denied?.missing).toEqual([githubWorkflowPushCapability]);
	expect(denied?.reason).toContain('GitHub workflow-file push authorization');
	expect(denied?.alertReason).toContain('dafuga/harness');
	expect(denied?.alertReason).toContain('harness-dcnuc3[bot]');
	expect(denied?.alertReason).toContain('denied');
	expect(denied?.alertReason).toContain('source-only changes on this host are unaffected');
	expect(denied?.alertReason).toContain('Do not broaden credentials or run a test push');

	const unknown = preflightTrackerCapabilities(item, target, unknownProfile);
	expect(unknown?.missing).toEqual([githubWorkflowPushCapability]);
	expect(unknown?.alertReason).toContain('unknown');

	expect(
		preflightTrackerCapabilities(item, target, { hostCapabilities: [githubWorkflowPushCapability] })
	).toMatchObject({ missing: [githubWorkflowPushCapability] });
	expect(preflightTrackerCapabilities(item, target, authorizedProfile)).toBeNull();
});

test('acceptance: dcnuc3 App-denied holds workflow-file task before launch; source-only proceeds', () =>
	withTempDir('tracker-wf-denied-', async (root) => {
		const held = qaSnapshotDispatch(root, {
			node: nuc,
			title: workflowTitle,
			notes: workflowNotes,
			capabilities: appDeniedProfile
		});
		await held.dispatcher.request(sampleId, { source: 'manual', token: sampleToken });
		await held.scheduler.tick(signal());
		await held.scheduler.tick(signal());
		expect(held.start).not.toHaveBeenCalled();
		const snapshot = held.repo.readSnapshot(sampleId);
		expect(snapshot.runs).toHaveLength(0);
		expect(snapshot.item).toMatchObject({ status: 'blocked', launch: null });
		expect(snapshot.item?.blockedReason).toContain('GitHub workflow-file push authorization');
		const alerts = Object.values(readWatchdogAlerts(held.store));
		expect(alerts).toHaveLength(1);
		expect(alerts[0]).toMatchObject({ item_id: sampleId, kind: 'cos-message', host: nuc });
		expect(alerts[0].reason).toContain('harness-dcnuc3[bot]');

		const sourceOnly = qaSnapshotDispatch(root, {
			node: nuc,
			title: sourceOnlyTitle,
			capabilities: appDeniedProfile
		});
		await sourceOnly.dispatcher.request(sampleId, { source: 'manual', token: sampleToken });
		await sourceOnly.scheduler.tick(signal());
		await sourceOnly.scheduler.tick(signal());
		expect(sourceOnly.start).toHaveBeenCalledTimes(1);
		expect(Object.values(readWatchdogAlerts(sourceOnly.store))).toHaveLength(0);
	}));

test('acceptance: unknown capability holds before launch; authorized runner launches cleanly', () =>
	withTempDir('tracker-wf-unknown-auth-', async (root) => {
		const unknown = qaSnapshotDispatch(root, {
			node: nuc,
			title: workflowTitle,
			notes: workflowNotes,
			capabilities: unknownProfile
		});
		await unknown.dispatcher.request(sampleId, { source: 'manual', token: sampleToken });
		await unknown.scheduler.tick(signal());
		expect(unknown.start).not.toHaveBeenCalled();
		expect(unknown.repo.readSnapshot(sampleId).item?.status).toBe('blocked');
		expect(Object.values(readWatchdogAlerts(unknown.store))[0]?.reason).toContain('unknown');

		const authorized = qaSnapshotDispatch(root, {
			node: 'daniel-primary-mbp',
			title: workflowTitle,
			notes: workflowNotes,
			capabilities: authorizedProfile
		});
		await authorized.dispatcher.request(sampleId, { source: 'manual', token: sampleToken });
		await authorized.scheduler.tick(signal());
		await authorized.scheduler.tick(signal());
		expect(authorized.start).toHaveBeenCalledTimes(1);
		expect(Object.values(readWatchdogAlerts(authorized.store))).toHaveLength(0);
	}));

test('trackerHostLaunch refreshes async workflowPushProbe and advertises capacity', () =>
	withTempDir('tracker-wf-host-wiring-', async (root) => {
		const env = qaSnapshotDispatch(root, { title: workflowTitle, notes: workflowNotes });
		const driverPath = join(root, 'driver.js');
		writeFileSync(
			driverPath,
			`#!${process.execPath}\nrequire('node:fs').readFileSync(0, 'utf8');process.stdout.write('[]');\n`,
			{ mode: 0o700 }
		);
		const parsed = trackerHostEffectsSchema.parse({
			mode: 'active',
			checkpoint: 'workflow-push-wiring-test',
			launch: {
				driver: driverPath,
				repositories: { harness: { repo: root, platform: 'linux' } },
				capabilities: {
					workflowPush: {
						'dafuga/harness': { identity: 'dafuga', state: 'authorized' }
					}
				}
			}
		});
		if (parsed.mode !== 'active' || !parsed.launch) throw new Error('expected active launch');
		const probeResult: WorkflowPushProbeResult = {
			projectRepos: { harness: 'dafuga/harness' },
			repositories: {
				'dafuga/harness': {
					repo: 'dafuga/harness',
					identity: 'dafuga',
					state: 'authorized',
					source: 'trusted-metadata'
				}
			}
		};
		const host = trackerHostLaunch(env.store, parsed.launch, {
			workflowPushProbe: async () => probeResult
		});
		const item = {
			id: sampleId,
			title: workflowTitle,
			notes: workflowNotes,
			project: 'harness',
			kind: 'task',
			status: 'open' as const
		};
		const rung = { id: 'neon', cli: 'gemini' as const, model: 'gemini-4-neon' };
		// Before initial refresh, fails closed (unknown)
		expect(host.policy.preflightCapabilities?.(item, { node: nuc, rung })?.missing).toEqual([
			githubWorkflowPushCapability
		]);
		await host.runner.refresh?.(signal(), []);
		expect(host.policy.preflightCapabilities?.(item, { node: nuc, rung })).toBeNull();
		expect(host.runner.capacity?.().capabilities?.workflowPush).toEqual({
			'dafuga/harness': { state: 'authorized', identity: 'dafuga' }
		});
	}));
