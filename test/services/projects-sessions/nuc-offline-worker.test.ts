import { expect, test } from 'vitest';
import { runMockRehearsal } from '../../../scripts/nuc-offline-worker';
import {
	buildNucLaunchPlan,
	checkNucOfflineItemScope,
	DEFAULT_NUC_OFFLINE_MODEL,
	selectNucOfflineItems,
	shouldActivateNucOffline
} from '../../../src/services/projects-sessions/nuc-offline-worker/nucOfflinePolicy';
import type {
	NucOfflineItem,
	NucOfflineStatusSnapshot
} from '../../../src/services/projects-sessions/nuc-offline-worker/nucOfflinePolicy.types';

test('Greymass dcnuc3 scope allows only Harness and RNG items and blocks BF, Harbor, personal, sensitive', () => {
	expect(
		checkNucOfflineItemScope({ id: 'a', title: 'Harness task', status: 'open', project: 'harness' })
	).toBeNull();
	expect(
		checkNucOfflineItemScope({ id: 'b', title: 'RNG craps', status: 'open', project: 'rng-craps' })
	).toBeNull();
	expect(
		checkNucOfflineItemScope({ id: 'c', title: 'BF task', status: 'open', project: 'buildflexity' })
	).toBe('forbidden-project');
	expect(
		checkNucOfflineItemScope({
			id: 'd',
			title: 'Harbor task',
			status: 'open',
			project: 'harbor-app'
		})
	).toBe('forbidden-project');
	expect(
		checkNucOfflineItemScope({ id: 'e', title: 'Nudge personal', status: 'open', project: 'nudge' })
	).toBe('forbidden-project');
	expect(
		checkNucOfflineItemScope({
			id: 'f',
			title: 'Harness secret rotation',
			status: 'open',
			project: 'harness',
			sensitive: true
		})
	).toBe('sensitive-item');
	expect(
		checkNucOfflineItemScope({ id: 'g', title: 'Unknown', status: 'open', project: 'other' })
	).toBe('not-harness-or-rng');
});

test('dcnuc3 offline worker stays in standby while hub is connected or a Mac is online', () => {
	const base: NucOfflineStatusSnapshot = {
		node: 'dcnuc3',
		role: 'spoke',
		dbId: 'db-1',
		syncConnected: true,
		lastPullAgeMs: 0,
		macsOffline: false
	};
	expect(shouldActivateNucOffline(base)).toEqual({
		active: false,
		reason: 'primary-hub-connected'
	});
	expect(shouldActivateNucOffline({ ...base, syncConnected: false, macsOffline: false })).toEqual({
		active: false,
		reason: 'mac-still-online'
	});
	expect(
		shouldActivateNucOffline({
			...base,
			syncConnected: false,
			macsOffline: true,
			lastPullAgeMs: 60_000
		})
	).toEqual({ active: false, reason: 'within-offline-grace' });
	expect(
		shouldActivateNucOffline({
			...base,
			syncConnected: false,
			macsOffline: true,
			lastPullAgeMs: 600_000
		})
	).toEqual({ active: true, reason: 'primary-hub-and-macs-offline' });
});

test('selectNucOfflineItems picks Harness/RNG items with Gemini Neon default and rejects forbidden projects', () => {
	const offline: NucOfflineStatusSnapshot = {
		node: 'dcnuc3',
		role: 'spoke',
		dbId: 'db-1',
		syncConnected: false,
		lastPullAgeMs: 600_000,
		macsOffline: true
	};
	const items: NucOfflineItem[] = [
		{ id: 'h1', title: 'Harness fix', status: 'open', project: 'harness' },
		{ id: 'bf1', title: 'BF deploy', status: 'open', project: 'buildflexity' },
		{ id: 'r1', title: 'RNG card', status: 'open', project: 'rng-card' }
	];
	const decision = selectNucOfflineItems(items, offline);
	expect(decision.active).toBe(true);
	expect(decision.eligible.map((item) => item.id)).toEqual(['h1', 'r1']);
	expect(decision.rejected).toEqual([{ id: 'bf1', reason: 'forbidden-project' }]);
	expect(buildNucLaunchPlan(decision.eligible[0])).toEqual({
		itemId: 'h1',
		model: DEFAULT_NUC_OFFLINE_MODEL,
		computer: 'dcnuc3',
		cli: 'agy'
	});
});

test('end-to-end mock rehearsal proves hub-down -> dcnuc3 pickup -> stale primary fenced -> clean reconcile', () => {
	const result = runMockRehearsal();
	expect(result.ok).toBe(true);
	expect(result.eligibleIds).toEqual(['mockharness1']);
	expect(result.plan.model).toBe(DEFAULT_NUC_OFFLINE_MODEL);
	expect(result.stalePrimaryRejected).toBe(true);
	expect(result.reconciled).toMatchObject({ applied: 2, skippedDuplicates: 0, nextEpoch: 3 });
	expect(result.finalPrimaryOpCount).toBe(3);
});
