import { expect, test } from 'vitest';
import { runMockRehearsal } from '../../../scripts/nuc-offline-worker';
import {
	buildNucLaunchPlan,
	checkNucLoad,
	checkNucOfflineItemScope,
	DEFAULT_NUC_OFFLINE_MODEL,
	FALLBACK_NUC_OFFLINE_MODEL,
	resolveNucOfflineModel,
	selectNucOfflineItems,
	shouldActivateNucOffline
} from '../../../src/services/projects-sessions/nuc-offline-worker/nucOfflinePolicy';
import type {
	NucOfflineItem,
	NucOfflineStatusSnapshot
} from '../../../src/services/projects-sessions/nuc-offline-worker/nucOfflinePolicy.types';

const offlineBase: NucOfflineStatusSnapshot = {
	node: 'dcnuc3',
	role: 'spoke',
	dbId: 'db-1',
	syncConnected: false,
	lastPullAgeMs: 600_000,
	macsOffline: true
};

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
		checkNucOfflineItemScope({ id: 'd', title: 'Harbor task', status: 'open', project: 'harbor-app' })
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
		...offlineBase,
		syncConnected: true,
		lastPullAgeMs: 0,
		macsOffline: false
	};
	expect(shouldActivateNucOffline(base)).toEqual({ active: false, reason: 'primary-hub-connected' });
	expect(shouldActivateNucOffline({ ...base, syncConnected: false, macsOffline: false })).toEqual({
		active: false,
		reason: 'mac-still-online'
	});
	expect(
		shouldActivateNucOffline({ ...base, syncConnected: false, macsOffline: true, lastPullAgeMs: 60_000 })
	).toEqual({ active: false, reason: 'within-offline-grace' });
	expect(shouldActivateNucOffline(offlineBase)).toEqual({
		active: true,
		reason: 'primary-hub-and-macs-offline'
	});
});

test('selectNucOfflineItems enforces readiness, concurrency, NUC load, and Astra fallback', () => {
	const items: NucOfflineItem[] = [
		{ id: 'h1', title: 'Harness fix', status: 'open', project: 'harness', priority: 'normal' },
		{ id: 'bf1', title: 'BF deploy', status: 'open', project: 'buildflexity' },
		{ id: 'r1', title: 'RNG card', status: 'open', project: 'rng-card', priority: 'urgent' },
		{ id: 'n1', title: 'Harness never', status: 'open', project: 'harness', neverAutoLaunch: true },
		{ id: 'held1', title: 'Harness held', status: 'open', project: 'harness', held: true },
		{ id: 'live1', title: 'Harness live', status: 'open', project: 'harness', claimedByLiveRun: true }
	];
	const decision = selectNucOfflineItems(items, offlineBase);
	expect(decision.active).toBe(true);
	expect(decision.eligible.map((item) => item.id)).toEqual(['r1', 'h1']);
	expect(decision.rejected).toEqual([
		{ id: 'bf1', reason: 'forbidden-project' },
		{ id: 'n1', reason: 'never-auto-launch' },
		{ id: 'held1', reason: 'not-ready' },
		{ id: 'live1', reason: 'claimed-by-live-run' }
	]);
	expect(buildNucLaunchPlan(decision.eligible[0])).toEqual({
		itemId: 'r1',
		model: DEFAULT_NUC_OFFLINE_MODEL,
		computer: 'dcnuc3',
		cli: 'agy'
	});
	expect(selectNucOfflineItems(items, { ...offlineBase, activeRuns: 2 }).eligible).toEqual([]);
	expect(
		selectNucOfflineItems(items, { ...offlineBase, activeRuns: 1 }).eligible.map((i) => i.id)
	).toEqual(['r1']);
	expect(checkNucLoad({ status: 'ok', cpuPct: 85, cpuTargetPct: 80 })).toBe('nuc-cpu-high');
	expect(checkNucLoad({ status: 'ok', ramPct: 80, ramTargetPct: 75 })).toBe('nuc-ram-high');
	expect(checkNucLoad({ status: 'ok', cores: 8, load1m: 12 })).toBe('nuc-load-high');
	expect(
		selectNucOfflineItems(items, { ...offlineBase, nucLoad: { status: 'ok', cpuPct: 90, cpuTargetPct: 80 } })
			.reason
	).toBe('nuc-cpu-high');
	expect(resolveNucOfflineModel({ ...offlineBase, geminiQuotaHeld: true })).toBe(
		FALLBACK_NUC_OFFLINE_MODEL
	);
	expect(buildNucLaunchPlan(decision.eligible[0], FALLBACK_NUC_OFFLINE_MODEL).cli).toBe('codex');
});

test('end-to-end mock rehearsal proves hub-down -> dcnuc3 pickup -> stale primary fenced -> clean reconcile -> hub return', () => {
	const result = runMockRehearsal();
	expect(result.ok).toBe(true);
	expect(result.eligibleIds).toEqual(['mockharness1']);
	expect(result.plan.model).toBe(DEFAULT_NUC_OFFLINE_MODEL);
	expect(result.actions).toEqual([
		{
			itemId: 'mockharness1',
			model: DEFAULT_NUC_OFFLINE_MODEL,
			computer: 'dcnuc3',
			placed: true,
			launched: true
		}
	]);
	expect(result.hubReturnStandby).toBe(true);
	expect(result.loggedDecisions).toBe(2);
	expect(result.stalePrimaryRejected).toBe(true);
	expect(result.reconciled).toMatchObject({ applied: 2, skippedDuplicates: 0, nextEpoch: 3 });
	expect(result.finalPrimaryOpCount).toBe(3);
});
