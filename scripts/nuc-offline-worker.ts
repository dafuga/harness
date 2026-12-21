#!/usr/bin/env bun
// @harness-uid u_ncoffwrkra
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { CloudFallbackQueueService } from '../src/services/projects-sessions/CloudFallbackQueueService';
import { CloudFallbackFenceError } from '../src/services/projects-sessions/cloud-fallback-queue/CloudFallbackFenceError';
import { InMemoryCloudFallbackStore } from '../src/services/projects-sessions/cloud-fallback-queue/InMemoryCloudFallbackStore';
import {
	buildNucLaunchPlan,
	DEFAULT_NUC_OFFLINE_GRACE_MS,
	DEFAULT_NUC_OFFLINE_MODEL,
	selectNucOfflineItems
} from '../src/services/projects-sessions/nuc-offline-worker/nucOfflinePolicy';
import type { NucOfflineStatusSnapshot } from '../src/services/projects-sessions/nuc-offline-worker/nucOfflinePolicy.types';
import {
	MOCK_DB_ID,
	createMockPrimary,
	mockCandidates,
	mockRehearsalOps,
	mockSeedEntry
} from './nuc-offline-worker.mock';

const enableFlagPath = join(homedir(), '.config', 'harness', 'nuc-offline-worker.enabled');

function buildRehearsalSummary(params: {
	decision: ReturnType<typeof selectNucOfflineItems>;
	plan: ReturnType<typeof buildNucLaunchPlan>;
	fallback: CloudFallbackQueueService;
	primary: ReturnType<typeof createMockPrimary>;
	clock: number;
}) {
	const { decision, plan, fallback, primary, clock } = params;
	const activated = fallback.activateFallback({
		expectedEpoch: 1,
		dbId: MOCK_DB_ID,
		baseSeq: 1,
		primaryStopped: true,
		fenceRecorded: true,
		preservedSpokeCursors: { dcnuc3: 1 }
	});
	const lease = { node: 'dcnuc3', expiresAt: clock + 4 * 3_600_000, revoked: false };
	const pushed = fallback.pushFromSpoke(lease, mockRehearsalOps(plan.itemId, plan.model));
	let stalePrimaryRejected = false;
	try {
		fallback.assertPrimaryCanWrite(1);
	} catch (error) {
		stalePrimaryRejected =
			error instanceof CloudFallbackFenceError && error.code === 'stale-hub-epoch';
	}
	const reconciled = fallback.reconcilePrimary(primary, activated.epoch);
	return {
		ok:
			decision.active &&
			decision.eligible.length === 1 &&
			stalePrimaryRejected &&
			reconciled.applied === 2,
		node: 'dcnuc3',
		plan,
		eligibleIds: decision.eligible.map((item) => item.id),
		rejected: decision.rejected,
		fallbackEpoch: activated.epoch,
		pushed,
		stalePrimaryRejected,
		reconciled,
		finalPrimaryOpCount: primary.entries.length
	};
}

function runMockRehearsal() {
	const clock = Date.now();
	const seed = mockSeedEntry();
	const primary = createMockPrimary(MOCK_DB_ID, seed);
	const store = new InMemoryCloudFallbackStore({
		primaryNode: 'daniel-primary-mbp',
		dbId: MOCK_DB_ID,
		baseSeq: 1
	});
	store.mirrorPrimaryOps([seed]);
	const fallback = new CloudFallbackQueueService({ store, now: () => clock });
	const status: NucOfflineStatusSnapshot = {
		node: 'dcnuc3',
		role: 'spoke',
		dbId: MOCK_DB_ID,
		syncConnected: false,
		lastPullAgeMs: 10 * 60_000,
		macsOffline: true
	};
	const decision = selectNucOfflineItems(mockCandidates(), status, {
		defaultModel: DEFAULT_NUC_OFFLINE_MODEL,
		offlineGraceMs: DEFAULT_NUC_OFFLINE_GRACE_MS,
		maxConcurrent: 2
	});
	const plan = buildNucLaunchPlan(decision.eligible[0]!, DEFAULT_NUC_OFFLINE_MODEL);
	return buildRehearsalSummary({ decision, plan, fallback, primary, clock });
}

function readLiveStatus(): NucOfflineStatusSnapshot {
	const result = spawnSync('tracker', ['status', '--json'], { encoding: 'utf8' });
	if (result.status !== 0) throw new Error(result.stderr || 'tracker status failed');
	const raw = JSON.parse(result.stdout) as {
		node: string;
		role: 'hub' | 'spoke';
		db_id: string;
		sync?: { connected?: boolean; lastPullOk?: string | null };
		machines?: Array<{ node: string; status: string; age_s?: number }>;
	};
	const lastPullMs = raw.sync?.lastPullOk ? Date.parse(raw.sync.lastPullOk) : 0;
	const macNodes = new Set(['daniel-primary-mbp', 'harbor-mbp-2']);
	const macs = (raw.machines ?? []).filter((machine) => macNodes.has(machine.node));
	const macsOffline =
		macs.length > 0 &&
		macs.every((machine) => machine.status === 'offline' || (machine.age_s ?? 0) >= 300);
	return {
		node: raw.node,
		role: raw.role,
		dbId: raw.db_id,
		syncConnected: raw.sync?.connected === true,
		lastPullAgeMs: lastPullMs > 0 ? Math.max(0, Date.now() - lastPullMs) : Number.MAX_SAFE_INTEGER,
		macsOffline
	};
}

if (import.meta.main) {
	const args = new Set(process.argv.slice(2));
	if (args.has('--mock-rehearsal')) {
		const summary = runMockRehearsal();
		console.log(JSON.stringify(summary, null, 2));
		process.exit(summary.ok ? 0 : 1);
	}
	const enabled = args.has('--force-enabled') || existsSync(enableFlagPath);
	const status = readLiveStatus();
	const decision = selectNucOfflineItems([], status);
	console.log(
		JSON.stringify(
			{ enabled, enableFlagPath, defaultModel: DEFAULT_NUC_OFFLINE_MODEL, status, decision },
			null,
			2
		)
	);
}

export { runMockRehearsal };
