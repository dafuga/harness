import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { expect } from '../../verificationExpect';
import { withTempDir } from '../../support/temporary';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { trackerHostEffectsSchema } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostEffectsSchema';
import { trackerHostLaunch } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch';
import {
	danielPrimarySnapshotWriterCapability as snapshotWriter,
	qaRoundsReadonlyExportCapability as readonlyExport,
	preflightTrackerCapabilities,
	requiredWorkerCapabilities,
	type TrackerWorkerCapabilityProfile
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWorkerCapabilities';
import { recoverTrackerSession } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerSessionRecovery';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { primary, sampleId, sampleToken, started } from '../../support/trackerDispatcherFixture';
import {
	failEmberWith402,
	mapQaTitle,
	qaSnapshotDispatch,
	qaTitle
} from '../../support/trackerCapabilityPreflightFixture';

const verifiedGemini: TrackerWorkerCapabilityProfile = {
	providerCapabilities: { gemini: [readonlyExport] },
	hostCapabilities: [snapshotWriter]
};
const museOnly: TrackerWorkerCapabilityProfile = {
	providerCapabilities: { muse: [readonlyExport] },
	hostCapabilities: [snapshotWriter]
};
const museAndCodex: TrackerWorkerCapabilityProfile = {
	providerCapabilities: { muse: [readonlyExport], codex: [readonlyExport] },
	hostCapabilities: [snapshotWriter]
};
const signal = () => new AbortController().signal;

test('replays run 4715 with missing capability: blocks without dispatch and sends one CoS alert', () =>
	withTempDir('tracker-preflight-missing-', async (root) => {
		const env = qaSnapshotDispatch(root);
		await env.dispatcher.request(sampleId, { source: 'manual', token: sampleToken });
		await env.scheduler.tick(signal());
		await env.scheduler.tick(signal());
		expect(env.start).not.toHaveBeenCalled();
		const snapshot = env.repo.readSnapshot(sampleId);
		expect(snapshot.runs).toHaveLength(0);
		expect(snapshot.item).toMatchObject({ status: 'blocked', launch: null, awaitingAnswer: false });
		expect(snapshot.item?.blockedReason).toContain('supported read-only rounds/results export');
		expect(snapshot.item?.blockedReason).toContain('daniel-primary-mbp snapshot writer');
		const alerts = Object.values(readWatchdogAlerts(env.store));
		expect(alerts).toHaveLength(1);
		expect(alerts[0]).toMatchObject({ item_id: sampleId, kind: 'cos-message', host: primary });
		expect(alerts[0].reason).toContain('Chief of Staff');
	}));

test('replays run 4715 on wrong host and with verified capability', () =>
	withTempDir('tracker-preflight-host-verified-', async (root) => {
		const wrongHost = qaSnapshotDispatch(root, { node: 'dcnuc3', capabilities: verifiedGemini });
		await wrongHost.dispatcher.request(sampleId, { source: 'manual', token: sampleToken });
		await wrongHost.scheduler.tick(signal());
		expect(wrongHost.start).not.toHaveBeenCalled();
		expect(wrongHost.repo.readSnapshot(sampleId).item?.blockedReason).toContain(
			'requires host daniel-primary-mbp, target is dcnuc3'
		);
		expect(Object.values(readWatchdogAlerts(wrongHost.store))).toHaveLength(1);

		const verified = qaSnapshotDispatch(root, { capabilities: verifiedGemini });
		await verified.dispatcher.request(sampleId, { source: 'manual', token: sampleToken });
		await verified.scheduler.tick(signal());
		await verified.scheduler.tick(signal());
		expect(verified.start).toHaveBeenCalledTimes(1);
		expect(verified.start.mock.calls[0][0].selection).toMatchObject({
			provider: 'gemini',
			model: 'gemini-4-neon'
		});
		expect(Object.values(readWatchdogAlerts(verified.store))).toHaveLength(0);
	}));

test('replays HTTP 402 fallback through the same capability preflight gate', () =>
	withTempDir('tracker-preflight-402-', async (root) => {
		const blocked = qaSnapshotDispatch(root, {
			title: mapQaTitle,
			model: null,
			capabilities: museOnly
		});
		await blocked.dispatcher.request(sampleId, { source: 'manual', token: sampleToken });
		const ember = started(await blocked.dispatcher.claim(sampleId, sampleToken));
		expect((await failEmberWith402(blocked.dispatcher, ember)).retry).toBeUndefined();
		await blocked.scheduler.tick(signal());
		expect(blocked.start).not.toHaveBeenCalled();
		expect(blocked.repo.readSnapshot(sampleId).item).toMatchObject({
			status: 'blocked',
			launch: null
		});
		expect(blocked.repo.readSnapshot(sampleId).item?.blockedReason).toContain('codex/gpt-6.2-sol');
		expect(Object.values(readWatchdogAlerts(blocked.store))).toHaveLength(1);

		const allowed = qaSnapshotDispatch(root, {
			title: mapQaTitle,
			model: null,
			capabilities: museAndCodex
		});
		await allowed.dispatcher.request(sampleId, { source: 'manual', token: sampleToken });
		const allowedEmber = started(await allowed.dispatcher.claim(sampleId, sampleToken));
		expect((await failEmberWith402(allowed.dispatcher, allowedEmber)).retry).toMatchObject({
			model: 'gpt-6.2-sol',
			attempt: 2
		});
		await allowed.scheduler.tick(signal());
		expect(allowed.start).toHaveBeenCalledTimes(1);
		expect(Object.values(readWatchdogAlerts(allowed.store))).toHaveLength(0);
	}));

test('blocks queued fallback at prepare and wires capabilities via trackerHostLaunch', () =>
	withTempDir('tracker-preflight-prepare-config-', async (root) => {
		const env = qaSnapshotDispatch(root, {
			title: mapQaTitle,
			model: null,
			capabilities: museAndCodex
		});
		await env.dispatcher.request(sampleId, { source: 'manual', token: sampleToken });
		const ember = started(await env.dispatcher.claim(sampleId, sampleToken));
		expect((await failEmberWith402(env.dispatcher, ember)).retry).toMatchObject({ attempt: 2 });
		env.setCapabilities({ hostCapabilities: [snapshotWriter] });
		await env.scheduler.tick(signal());
		expect(env.start).not.toHaveBeenCalled();
		expect(env.repo.readSnapshot(sampleId).item).toMatchObject({ status: 'blocked', launch: null });
		expect(Object.values(readWatchdogAlerts(env.store))).toHaveLength(1);

		const driverPath = join(root, 'driver.sh');
		writeFileSync(driverPath, '#!/bin/sh\nexit 0\n', { mode: 0o700 });
		const parsed = trackerHostEffectsSchema.parse({
			mode: 'active',
			checkpoint: 'preflight-test',
			launch: {
				driver: driverPath,
				repositories: { buildflexity: { repo: root, platform: 'macos' } },
				capabilities: {
					providerCapabilities: { claude: [readonlyExport] },
					hostCapabilities: [snapshotWriter]
				}
			}
		});
		if (parsed.mode !== 'active' || !parsed.launch) throw new Error('expected active launch');
		const preflight = trackerHostLaunch(env.store, parsed.launch).policy.preflightCapabilities;
		const item = { id: sampleId, title: qaTitle, kind: 'task', status: 'open' as const };
		expect(
			preflight?.(item, {
				node: primary,
				rung: { id: 'sonnet', cli: 'claude', model: 'claude-sonnet-5-5' }
			})
		).toBeNull();
		expect(
			preflight?.(item, {
				node: primary,
				rung: { id: 'neon', cli: 'gemini', model: 'gemini-4-neon' }
			})?.missing
		).toEqual([readonlyExport]);
	}));

test('an intake author never demands a capability; a real refusal names its trigger', () => {
	const filed = {
		id: sampleId,
		title: 'Takeoff ID stays the same after importing a layer',
		kind: 'task',
		status: 'open' as const,
		notes: 'Read the issue.\nAuthor: @buildflexity-qa-bot[bot]\nLabels: (none)',
		brief: 'Keep reports filed by app/buildflexity-qa-bot open.'
	};
	expect(requiredWorkerCapabilities(filed)).toEqual([]);
	expect(requiredWorkerCapabilities({ ...filed, notes: 'Author: @qa-snapshot' })).toEqual([]);
	const failure = preflightTrackerCapabilities(
		{ ...filed, notes: `${filed.notes}\nRead buildflexity-qa first.` },
		{ node: primary, rung: null }
	);
	expect(failure?.missing).toEqual([readonlyExport, snapshotWriter]);
	expect(failure?.alertReason).toContain('Triggered by "buildflexity-qa"');
	expect(failure?.alertReason).toContain(`tracker unblock ${sampleId}`);
});

test('a preflight refusal spends no relaunch attempt', () =>
	withTempDir('tracker-preflight-no-retry-', async (root) => {
		const { store } = qaSnapshotDispatch(root);
		store.appendLocal({ itemId: sampleId, fields: { status: 'in_progress' } });
		const item = new TrackerItemReadRepository(store.database).getStored(sampleId);
		const launch = async () => ({
			status: 'held' as const,
			reason: 'preflight missing capability on this computer'
		});
		const note = await recoverTrackerSession(store, { item, launch, now: 1780000000000 });
		expect(note).toBeNull();
		const saved = JSON.parse(store.getMeta(`tracker_session_recovery:${sampleId}`) ?? '{}');
		expect(saved).toMatchObject({ token: null, failures: [] });
	}));
