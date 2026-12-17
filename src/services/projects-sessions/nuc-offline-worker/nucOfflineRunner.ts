// @harness-uid u_ncoffwrkra
import {
	buildNucLaunchPlan,
	DEFAULT_NUC_OFFLINE_MODEL,
	selectNucOfflineItems
} from './nucOfflinePolicy';
import type {
	NucLoadSnapshot,
	NucOfflineItem,
	NucOfflineStatusSnapshot
} from './nucOfflinePolicy.types';
import type {
	NucOfflineActionResult,
	NucOfflineRunnerDeps,
	NucOfflineTickOptions,
	NucOfflineTickResult,
	RawTrackerAutolaunch,
	RawTrackerItem,
	RawTrackerMachine,
	RawTrackerRun,
	RawTrackerStatus
} from './nucOfflineRunner.types';

const MAC_NODES = new Set(['daniel-primary-mbp', 'harbor-mbp-2']);
const LIVE_RUN_STATES = new Set(['running', 'starting', 'queued']);

function isLiveRun(run: RawTrackerRun): boolean {
	if (run.ended_at != null) return false;
	return !run.state || LIVE_RUN_STATES.has(run.state);
}

export function parseLiveRunState(
	runs: readonly RawTrackerRun[],
	nodeName: string
): { liveRunItemIds: Set<string>; activeRunsOnNode: number } {
	const liveRunItemIds = new Set<string>();
	let activeRunsOnNode = 0;
	for (const run of runs) {
		if (!isLiveRun(run)) continue;
		liveRunItemIds.add(run.item_id);
		if (run.node === nodeName) activeRunsOnNode += 1;
	}
	return { liveRunItemIds, activeRunsOnNode };
}

function isFutureTimestamp(value: string | null | undefined, nowMs: number): boolean {
	if (!value) return false;
	const parsed = Date.parse(value);
	return Number.isFinite(parsed) && parsed > nowMs;
}

export function parseTrackerItems(
	rawItems: readonly RawTrackerItem[],
	liveRunItemIds: ReadonlySet<string>,
	nowMs: number
): NucOfflineItem[] {
	return rawItems.map((item) => ({
		id: item.id,
		title: item.title,
		status: item.status,
		project: item.project ?? null,
		agent: item.agent ?? null,
		computer: item.computer ?? null,
		sensitive: item.sensitive === true,
		blocked: Boolean(item.blocked_reason),
		awaitingAnswer: item.needs_daniel === true,
		neverAutoLaunch: item.schedule_off === true,
		held:
			isFutureTimestamp(item.remind_at, nowMs) ||
			item.schedule_status === 'item is already in progress',
		deleted: item.deleted === true,
		claimedByLiveRun: liveRunItemIds.has(item.id),
		priority: item.priority ?? null,
		due: item.due ?? null,
		createdAt: item.created_at ?? null
	}));
}

function resolveRamPct(machine: RawTrackerMachine): number | null {
	const actual = machine.utilization?.actual?.ram;
	if (typeof actual === 'number') return actual;
	const avail = machine.ram?.available_pct;
	return typeof avail === 'number' ? 100 - avail : null;
}

function resolveCpuPct(machine: RawTrackerMachine): number | null {
	const actual = machine.utilization?.actual?.cpu;
	if (typeof actual === 'number') return actual;
	return machine.cpu_busy_pct ?? null;
}

function toNucLoad(machine?: RawTrackerMachine): NucLoadSnapshot | null {
	if (!machine) return null;
	const target = machine.utilization?.target;
	return {
		status: machine.status,
		cpuPct: resolveCpuPct(machine),
		cpuTargetPct: target?.cpu ?? null,
		ramPct: resolveRamPct(machine),
		ramTargetPct: target?.ram ?? null,
		load1m: machine.load?.[0] ?? null,
		cores: machine.cores ?? null
	};
}

function areMacsOffline(machines: readonly RawTrackerMachine[]): boolean {
	const macs = machines.filter((machine) => MAC_NODES.has(machine.node));
	return (
		macs.length > 0 &&
		macs.every((machine) => machine.status === 'offline' || (machine.age_s ?? 0) >= 300)
	);
}

function resolveLastPullAgeMs(lastPullOk: string | null | undefined, nowMs: number): number {
	const lastPullMs = lastPullOk ? Date.parse(lastPullOk) : 0;
	return lastPullMs > 0 ? Math.max(0, nowMs - lastPullMs) : Number.MAX_SAFE_INTEGER;
}

function resolveReportedRuns(raw: RawTrackerStatus): number {
	const computers = raw.autolaunch?.computers ?? [];
	const entry = computers.find((item) => item.computer === raw.node);
	return entry?.active_runs ?? 0;
}

function resolveQuotaHolds(autolaunch: RawTrackerAutolaunch | null) {
	const holds = autolaunch?.quota_holds;
	return {
		geminiQuotaHeld: Boolean(holds?.gemini),
		codexQuotaHeld: Boolean(holds?.codex ?? autolaunch?.codex_paused)
	};
}

export function parseLiveStatus(
	raw: RawTrackerStatus,
	autolaunch: RawTrackerAutolaunch | null,
	activeRunsOnNode: number,
	nowMs: number
): NucOfflineStatusSnapshot {
	const machines = raw.machines ?? [];
	const localMachine = machines.find((machine) => machine.node === raw.node);
	const quotaHolds = resolveQuotaHolds(autolaunch);
	return {
		node: raw.node,
		role: raw.role,
		dbId: raw.db_id,
		syncConnected: raw.sync?.connected === true,
		lastPullAgeMs: resolveLastPullAgeMs(raw.sync?.lastPullOk, nowMs),
		macsOffline: areMacsOffline(machines),
		activeRuns: Math.max(activeRunsOnNode, resolveReportedRuns(raw)),
		nucLoad: toNucLoad(localMachine),
		...quotaHolds
	};
}

function placeAndLaunchItem(
	deps: NucOfflineRunnerDeps,
	itemId: string,
	model: string
): NucOfflineActionResult {
	let placed = false;
	try {
		deps.updateItem(itemId, 'dcnuc3', model);
		placed = true;
		deps.launchItem(itemId);
		return { itemId, model, computer: 'dcnuc3', placed: true, launched: true };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { itemId, model, computer: 'dcnuc3', placed, launched: false, error: message };
	}
}

export function executeNucOfflineTick(
	deps: NucOfflineRunnerDeps,
	options: NucOfflineTickOptions
): NucOfflineTickResult {
	const nowMs = deps.now();
	const rawStatus = deps.readStatus();
	const rawAutolaunch = deps.readAutolaunch();
	const { liveRunItemIds, activeRunsOnNode } = parseLiveRunState(deps.readRuns(), rawStatus.node);
	const status = parseLiveStatus(rawStatus, rawAutolaunch, activeRunsOnNode, nowMs);
	const candidates = parseTrackerItems(deps.readItems(), liveRunItemIds, nowMs);
	const decision = selectNucOfflineItems(candidates, status, options.config);
	const selectedModel = decision.model ?? null;
	const actions: NucOfflineActionResult[] = [];
	if (options.enabled && !options.dryRun && decision.active && selectedModel) {
		for (const item of decision.eligible) {
			const plan = buildNucLaunchPlan(item, selectedModel);
			actions.push(placeAndLaunchItem(deps, plan.itemId, plan.model));
		}
	}
	const result: NucOfflineTickResult = {
		at: new Date(nowMs).toISOString(),
		enabled: options.enabled,
		dryRun: options.dryRun,
		enableFlagPath: options.enableFlagPath,
		logPath: options.logPath,
		defaultModel: options.config?.defaultModel ?? DEFAULT_NUC_OFFLINE_MODEL,
		selectedModel,
		status,
		candidateCount: candidates.length,
		decision,
		actions
	};
	deps.appendLog(JSON.stringify(result));
	return result;
}

export { createTrackerCliDeps } from './nucOfflineCliDeps';
