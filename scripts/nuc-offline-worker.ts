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
import type {
	NucOfflineItem,
	NucOfflineStatusSnapshot
} from '../src/services/projects-sessions/nuc-offline-worker/nucOfflinePolicy.types';
import type {
	TrackerHubJournalEntry,
	TrackerHubOperation
} from '../src/services/projects-sessions/TrackerHubSyncService.types';

const enableFlagPath = join(homedir(), '.config', 'harness', 'nuc-offline-worker.enabled');

function createMockPrimary(dbId: string, seed: TrackerHubJournalEntry) {
	const entries: TrackerHubJournalEntry[] = [seed];
	const seen = new Set([seed.op_id]);
	let max = seed.seq;
	return {
		dbId,
		entries,
		maxSeq: () => max,
		applyOps(ops: readonly TrackerHubOperation[]) {
			let applied = 0;
			for (const op of ops) {
				if (seen.has(op.op_id)) continue;
				seen.add(op.op_id);
				max += 1;
				entries.push({ ...op, seq: max });
				applied += 1;
			}
			return applied;
		}
	};
}

function mockCandidates(): NucOfflineItem[] {
	return [
		{
			id: 'mockharness1',
			title: 'Harness: mock offline NUC verification task',
			status: 'open',
			project: 'harness'
		},
		{
			id: 'mockbf1',
			title: 'BF: must never run on dcnuc3',
			status: 'open',
			project: 'buildflexity'
		},
		{
			id: 'mockharbor1',
			title: 'Harbor: must never run on dcnuc3',
			status: 'open',
			project: 'harbor'
		},
		{
			id: 'mockpersonal1',
			title: 'Personal: must never run on dcnuc3',
			status: 'open',
			project: 'personal'
		}
	];
}

function runMockRehearsal() {
	const clock = Date.now();
	const dbId = '73cea478-023e-4957-a660-f666f0dfd7a3';
	const seed: TrackerHubJournalEntry = {
		op_id: '001797520000001-000001-daniel-primary-mbp',
		hlc: '001797520000001-000001-daniel-primary-mbp',
		node: 'daniel-primary-mbp',
		item_id: 'mockharness1',
		fields: {
			title: 'Harness: mock offline NUC verification task',
			status: 'open',
			project: 'harness'
		},
		actor: 'daniel-primary-mbp',
		seq: 1
	};
	const primary = createMockPrimary(dbId, seed);
	const store = new InMemoryCloudFallbackStore({
		primaryNode: 'daniel-primary-mbp',
		dbId,
		baseSeq: 1
	});
	store.mirrorPrimaryOps([seed]);
	const fallback = new CloudFallbackQueueService({ store, now: () => clock });
	const status: NucOfflineStatusSnapshot = {
		node: 'dcnuc3',
		role: 'spoke',
		dbId,
		syncConnected: false,
		lastPullAgeMs: 10 * 60_000,
		macsOffline: true
	};
	const decision = selectNucOfflineItems(mockCandidates(), status, {
		defaultModel: DEFAULT_NUC_OFFLINE_MODEL,
		offlineGraceMs: DEFAULT_NUC_OFFLINE_GRACE_MS,
		maxConcurrent: 2
	});
	const activated = fallback.activateFallback({
		expectedEpoch: 1,
		dbId,
		baseSeq: 1,
		primaryStopped: true,
		fenceRecorded: true,
		preservedSpokeCursors: { dcnuc3: 1 }
	});
	const lease = { node: 'dcnuc3', expiresAt: clock + 4 * 3_600_000, revoked: false };
	const plan = buildNucLaunchPlan(decision.eligible[0]!, DEFAULT_NUC_OFFLINE_MODEL);
	const pushed = fallback.pushFromSpoke(lease, [
		{
			op_id: '001797520005000-000001-dcnuc3',
			hlc: '001797520005000-000001-dcnuc3',
			node: 'dcnuc3',
			item_id: plan.itemId,
			fields: { status: 'in_progress', note: `Started on dcnuc3 with ${plan.model}` },
			actor: 'dcnuc3'
		},
		{
			op_id: '001797520006000-000002-dcnuc3',
			hlc: '001797520006000-000002-dcnuc3',
			node: 'dcnuc3',
			item_id: plan.itemId,
			fields: { status: 'done', note: 'Mock offline NUC rehearsal succeeded' },
			actor: 'dcnuc3'
		}
	]);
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
