// @harness-uid u_ncoffwrkra
import { CloudFallbackQueueService } from '../CloudFallbackQueueService';
import { CloudFallbackFenceError } from '../cloud-fallback-queue/CloudFallbackFenceError';
import { InMemoryCloudFallbackStore } from '../cloud-fallback-queue/InMemoryCloudFallbackStore';
import type {
	TrackerHubJournalEntry,
	TrackerHubOperation
} from '../TrackerHubSyncService.types';
import {
	buildNucLaunchPlan,
	DEFAULT_NUC_OFFLINE_GRACE_MS,
	DEFAULT_NUC_OFFLINE_MODEL
} from './nucOfflinePolicy';
import { executeNucOfflineTick } from './nucOfflineRunner';
import type {
	NucOfflineRunnerDeps,
	RawTrackerItem,
	RawTrackerRun,
	RawTrackerStatus
} from './nucOfflineRunner.types';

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

function mockRawItems(clock: number): RawTrackerItem[] {
	return [
		{ id: 'mockharness1', title: 'Harness: mock offline NUC verification task', status: 'open', project: 'harness', agent: 'harness' },
		{ id: 'mocknever1', title: 'Harness: must not auto-launch', status: 'open', project: 'harness', agent: 'harness', schedule_off: true },
		{ id: 'mockheld1', title: 'Harness: snoozed reminder', status: 'open', project: 'harness', agent: 'harness', remind_at: new Date(clock + 3_600_000).toISOString() },
		{ id: 'mocklive1', title: 'Harness: already claimed by live run', status: 'open', project: 'harness', agent: 'harness' },
		{ id: 'mockbf1', title: 'BF: must never run on dcnuc3', status: 'open', project: 'buildflexity' },
		{ id: 'mockharbor1', title: 'Harbor: must never run on dcnuc3', status: 'open', project: 'harbor' },
		{ id: 'mockpersonal1', title: 'Personal: must never run on dcnuc3', status: 'open', project: 'personal' }
	];
}

function createMockStatus(dbId: string, clock: number, connected: boolean): RawTrackerStatus {
	return {
		node: 'dcnuc3',
		role: 'spoke',
		db_id: dbId,
		sync: { connected, lastPullOk: new Date(connected ? clock - 5_000 : clock - 10 * 60_000).toISOString() },
		machines: [
			{ node: 'daniel-primary-mbp', status: connected ? 'ok' : 'offline', age_s: connected ? 5 : 600 },
			{ node: 'harbor-mbp-2', status: 'offline', age_s: 3600 },
			{ node: 'dcnuc3', status: 'ok', cores: 8, load: [1.2, 1.0, 0.9], cpu_busy_pct: 15, ram: { available_pct: 80 } }
		],
		autolaunch: { computers: [{ computer: 'dcnuc3', active_runs: 1 }] }
	};
}

function createRehearsalDeps(dbId: string, clock: number) {
	let connected = false;
	const logs: string[] = [];
	const runs: RawTrackerRun[] = [{ id: 1, item_id: 'mocklive1', state: 'running', ended_at: null, node: 'dcnuc3' }];
	const deps: NucOfflineRunnerDeps = {
		readStatus: () => createMockStatus(dbId, clock, connected),
		readAutolaunch: () => ({ quota_holds: { gemini: null, codex: null } }),
		readItems: () => mockRawItems(clock),
		readRuns: () => runs,
		updateItem: () => undefined,
		launchItem: (id) => {
			runs.push({ id: runs.length + 1, item_id: id, state: 'running', ended_at: null, node: 'dcnuc3' });
		},
		appendLog: (line) => logs.push(line),
		now: () => clock
	};
	return { deps, setConnected: (v: boolean) => (connected = v), logs, runs };
}

function runFallbackRehearsal(dbId: string, clock: number, itemId: string, model: string) {
	const seed: TrackerHubJournalEntry = {
		op_id: '001797520000001-000001-daniel-primary-mbp',
		hlc: '001797520000001-000001-daniel-primary-mbp',
		node: 'daniel-primary-mbp',
		item_id: itemId,
		fields: { title: 'Harness: mock offline NUC verification task', status: 'open', project: 'harness' },
		actor: 'daniel-primary-mbp',
		seq: 1
	};
	const primary = createMockPrimary(dbId, seed);
	const store = new InMemoryCloudFallbackStore({ primaryNode: 'daniel-primary-mbp', dbId, baseSeq: 1 });
	store.mirrorPrimaryOps([seed]);
	const fallback = new CloudFallbackQueueService({ store, now: () => clock });
	const activated = fallback.activateFallback({
		expectedEpoch: 1,
		dbId,
		baseSeq: 1,
		primaryStopped: true,
		fenceRecorded: true,
		preservedSpokeCursors: { dcnuc3: 1 }
	});
	const lease = { node: 'dcnuc3', expiresAt: clock + 4 * 3_600_000, revoked: false };
	const pushed = fallback.pushFromSpoke(lease, [
		{
			op_id: '001797520005000-000001-dcnuc3',
			hlc: '001797520005000-000001-dcnuc3',
			node: 'dcnuc3',
			item_id: itemId,
			fields: { status: 'in_progress', note: `Started on dcnuc3 with ${model}` },
			actor: 'dcnuc3'
		},
		{
			op_id: '001797520006000-000002-dcnuc3',
			hlc: '001797520006000-000002-dcnuc3',
			node: 'dcnuc3',
			item_id: itemId,
			fields: { status: 'done', note: 'Mock offline NUC rehearsal succeeded' },
			actor: 'dcnuc3'
		}
	]);
	let stalePrimaryRejected = false;
	try {
		fallback.assertPrimaryCanWrite(1);
	} catch (error) {
		stalePrimaryRejected = error instanceof CloudFallbackFenceError && error.code === 'stale-hub-epoch';
	}
	const reconciled = fallback.reconcilePrimary(primary, activated.epoch);
	return { fallbackEpoch: activated.epoch, pushed, stalePrimaryRejected, reconciled, finalPrimaryOpCount: primary.entries.length };
}

export function runNucMockRehearsal(enableFlagPath: string, logPath: string) {
	const clock = Date.now();
	const dbId = '73cea478-023e-4957-a660-f666f0dfd7a3';
	const rehearsal = createRehearsalDeps(dbId, clock);
	const tickOpts = {
		enabled: true,
		dryRun: false,
		enableFlagPath,
		logPath,
		config: { defaultModel: DEFAULT_NUC_OFFLINE_MODEL, offlineGraceMs: DEFAULT_NUC_OFFLINE_GRACE_MS, maxConcurrent: 2 }
	};
	const offlineTick = executeNucOfflineTick(rehearsal.deps, tickOpts);
	const picked = offlineTick.decision.eligible[0];
	const plan = buildNucLaunchPlan(picked, DEFAULT_NUC_OFFLINE_MODEL);
	const syncProof = runFallbackRehearsal(dbId, clock, plan.itemId, plan.model);
	rehearsal.setConnected(true);
	const returnTick = executeNucOfflineTick(rehearsal.deps, tickOpts);
	const hubReturnStandby = !returnTick.decision.active && returnTick.actions.length === 0;
	const ok =
		offlineTick.decision.active &&
		offlineTick.decision.eligible.length === 1 &&
		offlineTick.actions.length === 1 &&
		offlineTick.actions[0].launched &&
		hubReturnStandby &&
		rehearsal.runs.length === 2 &&
		rehearsal.logs.length === 2 &&
		syncProof.stalePrimaryRejected &&
		syncProof.reconciled.applied === 2;
	return {
		ok,
		node: 'dcnuc3',
		plan,
		eligibleIds: offlineTick.decision.eligible.map((item) => item.id),
		rejected: offlineTick.decision.rejected,
		actions: offlineTick.actions,
		hubReturnStandby,
		loggedDecisions: rehearsal.logs.length,
		...syncProof
	};
}
