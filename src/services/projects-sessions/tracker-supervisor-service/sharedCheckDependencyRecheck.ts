// @harness-uid u_46eur7qage
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { recordWatchdogAlert } from '../tracker-native-runtime-service/trackerHostWatchdogAlerts';
import { commitSharedCheckResumeOrHold, surfaceLeafToCos } from './sharedCheckDependencyCommit';
import type {
	SharedCheckChainNode,
	SharedCheckDependencyRecheckPort,
	SharedCheckDependencyRecord,
	SharedCheckRecheckOutcome,
	UpstreamPullInspection
} from './sharedCheckDependencyRecheck.types';
import {
	ensureSharedCheckDependencySchema,
	hasRecordedWakeup,
	listActiveSharedCheckDependencies,
	resolveSharedCheckDependencyLeaf
} from './sharedCheckDependencyStore';

const inFlightRechecks = new WeakMap<
	TrackerPersistenceService,
	Map<string, Promise<SharedCheckRecheckOutcome>>
>();

/** Recheck blocked PRs whose shared-check upstream dependency has landed on main. */
export async function recheckSharedCheckDependencies(
	store: TrackerPersistenceService,
	port: SharedCheckDependencyRecheckPort,
	options: { now?: () => number; signal?: AbortSignal } = {}
): Promise<SharedCheckRecheckOutcome[]> {
	ensureSharedCheckDependencySchema(store.database);
	const records = listActiveSharedCheckDependencies(store.database);
	const outcomes: SharedCheckRecheckOutcome[] = [];
	for (const record of records) {
		options.signal?.throwIfAborted();
		outcomes.push(await recheckSingleItem(store, record, port, options));
	}
	return outcomes;
}

function recheckSingleItem(
	store: TrackerPersistenceService,
	record: SharedCheckDependencyRecord,
	port: SharedCheckDependencyRecheckPort,
	options: { now?: () => number; signal?: AbortSignal }
): Promise<SharedCheckRecheckOutcome> {
	let map = inFlightRechecks.get(store);
	if (!map) {
		map = new Map();
		inFlightRechecks.set(store, map);
	}
	const existing = map.get(record.item_id);
	if (existing) {
		return existing.then(() => ({
			itemId: record.item_id,
			action: 'deduplicated',
			reason: 'simultaneous shared-check wakeup deduplicated'
		}));
	}
	const pending = evaluateDependency(store, record, port, options).finally(() => {
		map?.delete(record.item_id);
	});
	map.set(record.item_id, pending);
	return pending;
}

async function evaluateDependency(
	store: TrackerPersistenceService,
	record: SharedCheckDependencyRecord,
	port: SharedCheckDependencyRecheckPort,
	options: { now?: () => number; signal?: AbortSignal }
): Promise<SharedCheckRecheckOutcome> {
	const at = (options.now ?? Date.now)();
	const { chain, openLeaf } = resolveSharedCheckDependencyLeaf(store.database, record.item_id);
	const pull = record.upstream_pr
		? await port.inspectUpstreamPull(record.repo, record.upstream_pr, options.signal)
		: null;
	if (openLeaf || !isPullVerifiedMerged(record.upstream_pr, pull)) {
		return handleStillOpen(store, record, { chain, openLeaf, pull, at });
	}
	return verifyFreshMainAndResume(store, record, {
		port,
		mergeCommitOid: pull?.mergeCommitOid ?? null,
		at,
		signal: options.signal
	});
}

function isPullVerifiedMerged(
	upstreamPr: number | null,
	pull: UpstreamPullInspection | null
): boolean {
	if (!upstreamPr) return true;
	return pull?.state === 'MERGED' && Boolean(pull.mergeCommitOid);
}

function handleStillOpen(
	store: TrackerPersistenceService,
	record: SharedCheckDependencyRecord,
	ctx: {
		chain: SharedCheckChainNode[];
		openLeaf: SharedCheckChainNode | null;
		pull: UpstreamPullInspection | null;
		at: number;
	}
): SharedCheckRecheckOutcome {
	const leafId = ctx.openLeaf?.itemId ?? record.upstream_item_id ?? null;
	const pullState = ctx.pull?.state ?? null;
	surfaceLeafToCos(store, record, { chain: ctx.chain, leafId, pullState, at: ctx.at });
	const reason = ctx.openLeaf
		? `upstream leaf ${ctx.openLeaf.itemId.slice(0, 6)} is still ${ctx.openLeaf.status}`
		: `upstream PR #${record.upstream_pr} is ${pullState ?? 'OPEN'}`;
	return { itemId: record.item_id, action: 'still-open', leafItemId: leafId, reason };
}

async function verifyFreshMainAndResume(
	store: TrackerPersistenceService,
	record: SharedCheckDependencyRecord,
	ctx: {
		port: SharedCheckDependencyRecheckPort;
		mergeCommitOid: string | null;
		at: number;
		signal?: AbortSignal;
	}
): Promise<SharedCheckRecheckOutcome> {
	const mainSha = await ctx.port.readMainHead(record.repo, record.base_branch, ctx.signal);
	if (!mainSha)
		return {
			itemId: record.item_id,
			action: 'still-open',
			reason: `unable to read fresh ${record.base_branch} head for ${record.repo}`
		};
	const upstream = record.upstream_pr
		? `pr:${record.upstream_pr}`
		: `item:${record.upstream_item_id}`;
	const wakeupKey = `${upstream}:${ctx.mergeCommitOid ?? 'merged'}:${mainSha}`;
	const skipped = checkSkipRecheck(store, record, mainSha, wakeupKey);
	if (skipped) return skipped;
	const recheck = await ctx.port.recheckFreshMain(
		{
			itemId: record.item_id,
			owner: record.owner,
			repo: record.repo,
			pr: record.pr,
			head: record.head,
			baseBranch: record.base_branch,
			mainSha,
			upstreamItemId: record.upstream_item_id,
			upstreamPr: record.upstream_pr,
			mergeCommitOid: ctx.mergeCommitOid
		},
		ctx.signal
	);
	if (!recheck.ok) return failMainRecheck(store, record, recheck, ctx.at);
	return commitSharedCheckResumeOrHold(store, record, {
		mainSha: recheck.mainSha,
		mergeCommitOid: ctx.mergeCommitOid,
		wakeupKey,
		at: ctx.at,
		autoLaunchPaused: ctx.port.isAutoLaunchPaused?.() === true
	});
}

function checkSkipRecheck(
	store: TrackerPersistenceService,
	record: SharedCheckDependencyRecord,
	mainSha: string,
	wakeupKey: string
): SharedCheckRecheckOutcome | null {
	if (hasRecordedWakeup(store.database, record.item_id, wakeupKey))
		return {
			itemId: record.item_id,
			action: 'deduplicated',
			mainSha,
			wakeupKey,
			reason: 'wakeup already processed for verified merge and fresh main'
		};
	if (record.last_recheck_main === mainSha && record.last_recheck_status === 'failed')
		return {
			itemId: record.item_id,
			action: 'recheck-failed',
			mainSha,
			reason: `fresh ${record.base_branch} (${mainSha}) already failed recheck`
		};
	return null;
}

function failMainRecheck(
	store: TrackerPersistenceService,
	record: SharedCheckDependencyRecord,
	recheck: { mainSha: string; reason?: string },
	at: number
): SharedCheckRecheckOutcome {
	store.database
		.prepare(
			`UPDATE tracker_shared_check_dependencies
			SET last_recheck_main = ?, last_recheck_status = 'failed', updated_at = ?
			WHERE item_id = ?`
		)
		.run(recheck.mainSha, at, record.item_id);
	recordWatchdogAlert(
		store,
		{
			itemId: record.item_id,
			kind: 'shared-check-main-recheck',
			identity: `${record.item_id}:${recheck.mainSha}`,
			reason: `Fresh ${record.base_branch} (${recheck.mainSha}) recheck failed for PR #${record.pr}: ${recheck.reason ?? 'unknown failure'} (owner: ${record.owner}).`,
			localOnly: true
		},
		at
	);
	return {
		itemId: record.item_id,
		action: 'recheck-failed',
		mainSha: recheck.mainSha,
		reason: recheck.reason ?? `fresh ${record.base_branch} recheck failed`
	};
}
