// @harness-uid u_bl6xl2h4a3
import { readFileSync } from 'node:fs';
import { isTrackerAwaitingAnswer } from '../../../utils/projects-sessions/isTrackerAwaitingAnswer';
import { z } from 'zod';
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerDispatchRepository } from '../../../repositories/projects-sessions/TrackerDispatchRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { canonicalNode } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import { trackerRunnerSample } from './nativeTrackerLinks';
import {
	trackerClaudePreferredSince,
	trackerClaudePreferredUntil,
	trackerGeminiPreferredUntil
} from './trackerProviderPreference';
import { trackerDueItemPreview } from './readTrackerDuePreview';
import { trackerTaskTable } from './trackerTaskTable';
import type { TrackerDispatchPolicy } from '../../agents-providers/TrackerDispatcherService.types';

const machineSample = z.object({ node: z.string().min(1), at: z.string(), runner: z.unknown() });

/** Both the show route and the supervisor status describe a waiting request from here. */
export function trackerItemViews(
	runtime: TrackerNativeRuntimeService,
	pickModel?: TrackerDispatchPolicy['pickModel']
) {
	return {
		schedulePreview: (item: TrackerItem) => trackerDueItemPreview(runtime, item),
		claudePreferredUntil: () => trackerClaudePreferredUntil(runtime.store, runtime.now()),
		geminiPreferredUntil: () => trackerGeminiPreferredUntil(runtime.store, runtime.now()),
		taskTable: () => currentTaskTable(runtime),
		previewModel: pickModel && ((item: TrackerItem) => localModelPreview(runtime, item, pickModel)),
		claudePreferredSince: () => trackerClaudePreferredSince(runtime.store, runtime.now()),
		launchWait: runtime.scheduler && ((item: TrackerItem) => trackerLaunchWait(runtime, item))
	};
}

function localModelPreview(
	runtime: TrackerNativeRuntimeService,
	item: TrackerItem,
	pickModel: TrackerDispatchPolicy['pickModel']
) {
	const table = currentTaskTable(runtime);
	if (!table || !(table.defaultAntigravity ?? table.mapEmberEscapes)) return undefined;
	const { store } = runtime;
	const target = canonicalNode(item.launch_target ?? item.computer ?? store.node, {});
	if (target !== store.node && target !== 'auto') return undefined;
	const { item: dispatchItem } = new TrackerDispatchRepository(store).readSnapshot(item.id);
	if (!dispatchItem) return undefined;
	const pick = pickModel(dispatchItem, store.node);
	return 'error' in pick ? undefined : pick;
}

function currentTaskTable({ store, ladderConfig, now }: TrackerNativeRuntimeService) {
	return trackerTaskTable(store, ladderConfig?.autolaunch?.modelStatusFile, now());
}

/** Why a requested launch has not started, from stored state and each launcher's latest report. */
export function trackerLaunchWait(runtime: TrackerNativeRuntimeService, item: TrackerItem) {
	const node = canonicalNode(runtime.store.node, {});
	const target = item.launch_target ?? item.computer;
	const computer = target && target !== 'auto' ? canonicalNode(target, {}) : node;
	const reason =
		itemWait(item) ??
		parityGateWait(runtime, item) ??
		(computer === node ? localWait(runtime, item) : peerWait(runtime, item, computer));
	return { computer, reason };
}

/** Every request without a started run, split into launchable and held ones. */
export function trackerRequestWaits(runtime: TrackerNativeRuntimeService) {
	const items = new TrackerItemReadRepository(runtime.store.database, runtime.now);
	const requests = (runtime.scheduler?.status(0).stuck ?? []).map(({ id, title }) => ({
		id,
		title,
		...trackerLaunchWait(runtime, items.getStored(id))
	}));
	return {
		ready: requests.filter(({ reason }) => reason === 'ready'),
		skipped: requests.filter(({ reason }) => reason !== 'ready')
	};
}

/** The latest valid machine report from each computer. */
export function trackerMachineSamples(runtime: TrackerNativeRuntimeService) {
	const samples = new Map<string, z.infer<typeof machineSample>>();
	for (const value of runtime.fleetSamples?.() ?? []) {
		const sample = machineSample.safeParse(value).data;
		if (sample && Number.isFinite(Date.parse(sample.at))) samples.set(sample.node, sample);
	}
	return samples;
}

export function machineOffline(sampledAt: string | undefined, now: number) {
	return !sampledAt || now - Date.parse(sampledAt) > 300_000;
}

type ParityVerdictFile = {
	checkedAt?: string;
	items?: Record<string, { mode?: string; ready?: boolean; blockers?: string[] }>;
};

/**
 * Signed-in Hub parity launches wait on the verified isolated Hub gate when the
 * operator publishes a credential-free verdict file (HUB_PARITY_VERDICT_FILE,
 * written from `hub-parity-gate --json`). Only items named in the file are
 * gated; every other launch is unaffected. See packages/desktop hub-parity-gate.
 */
function readParityVerdict(file: string): ParityVerdictFile | undefined {
	try {
		return JSON.parse(readFileSync(file, 'utf8')) as ParityVerdictFile;
	} catch {
		return undefined;
	}
}

type ParityEntry = NonNullable<ParityVerdictFile['items']>[string];

function blockedParityReason(entry: ParityEntry): string {
	const reasons = (entry.blockers ?? []).filter((text) => typeof text === 'string' && text);
	return `waiting on Hub parity gate (${entry.mode ?? 'signed-in'}): ${reasons.join('; ') || 'prerequisites missing'}`;
}

function parityEntryWait(
	verdict: ParityVerdictFile,
	itemId: string,
	now: number
): string | 'ready' | undefined {
	const entry = verdict.items?.[itemId];
	if (!entry) return undefined;
	const checked = Date.parse(verdict.checkedAt ?? '');
	if (!Number.isFinite(checked) || now - checked > 30 * 60_000) return 'stale';
	return entry.ready ? 'ready' : blockedParityReason(entry);
}

export function parityGateWait(
	runtime: Pick<TrackerNativeRuntimeService, 'now'>,
	item: Pick<TrackerItem, 'id'>
): string | undefined {
	const file = process.env.HUB_PARITY_VERDICT_FILE;
	if (!file) return undefined;
	const verdict = readParityVerdict(file);
	if (!verdict) return 'waiting on Hub parity gate: verdict file unreadable';
	const wait = parityEntryWait(verdict, item.id, runtime.now());
	if (wait === undefined || wait === 'ready') return undefined;
	if (wait === 'stale')
		return 'waiting on Hub parity gate: verdict stale, refresh readiness evidence';
	return wait;
}

function itemWait(item: TrackerItem): string | undefined {
	if (item.deleted) return 'item is deleted';
	if (item.status === 'done' || item.status === 'ignored') return `item is ${item.status}`;
	if (item.kind === 'plan') return 'item is a plan; only tasks can launch';
	if (item.status === 'blocked') return item.blocked_reason ?? 'item is blocked';
	return isTrackerAwaitingAnswer(item) ? 'waiting on Daniel' : undefined;
}

function localWait({ scheduler }: TrackerNativeRuntimeService, item: TrackerItem) {
	const runner = scheduler?.runnerStatus(Number.MAX_SAFE_INTEGER);
	if (!runner?.enabled) return 'launcher disabled on this computer';
	return reportedWait(runner, item) ?? 'ready';
}

function peerWait(runtime: TrackerNativeRuntimeService, item: TrackerItem, computer: string) {
	if (!runtime.fleetSamples) return `queued on ${computer}`;
	const sample = trackerMachineSamples(runtime).get(computer);
	if (machineOffline(sample?.at, runtime.now())) return `waiting for ${computer} to sync`;
	const runner = trackerRunnerSample.safeParse(sample?.runner).data;
	if (runner?.enabled === false) return `launcher disabled on ${computer}`;
	return (runner && reportedWait(runner, item)) ?? `queued on ${computer}`;
}

/** A hold reported for an earlier request of this item says nothing about the current one. */
function reportedWait(
	{ waiting, waiting_tokens }: z.infer<typeof trackerRunnerSample>,
	{ id, auto }: TrackerItem
) {
	const token = waiting_tokens?.[id];
	return token === undefined || token === auto ? waiting?.[id] : undefined;
}
