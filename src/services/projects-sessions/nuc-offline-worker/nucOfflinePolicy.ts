// @harness-uid u_ncoffwrkra
import type {
	NucLoadSnapshot,
	NucOfflineDecision,
	NucOfflineItem,
	NucOfflineLaunchPlan,
	NucOfflineStatusSnapshot,
	NucOfflineWorkerConfig
} from './nucOfflinePolicy.types';

export const DEFAULT_NUC_OFFLINE_MODEL = 'gemini-4-neon:medium';
export const FALLBACK_NUC_OFFLINE_MODEL = 'gpt-6.3-astra:medium';
export const DEFAULT_NUC_OFFLINE_GRACE_MS = 5 * 60_000;
const DEFAULT_CPU_TARGET_PCT = 80;
const DEFAULT_RAM_TARGET_PCT = 75;
const LOAD_PER_CORE_LIMIT = 1.25;

const forbiddenPattern =
	/\b(buildflexity|bf|harbor|personal|nudge|fluora|stepwise|cruise|novaylo)\b/i;
const allowedProjectPattern = /^(harness|rng(?:[-_][a-z0-9-]+)?)$/i;
const priorityRank: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

/** Hard Greymass boundary: dcnuc3 only works Harness and RNG items, never BF/Harbor/personal. */
export function checkNucOfflineItemScope(item: NucOfflineItem): string | null {
	if (item.sensitive) return 'sensitive-item';
	const haystack = `${item.project ?? ''} ${item.agent ?? ''} ${item.title}`;
	if (forbiddenPattern.test(haystack)) return 'forbidden-project';
	const project = (item.project ?? '').trim();
	const agent = (item.agent ?? '').trim();
	if (allowedProjectPattern.test(project) || allowedProjectPattern.test(agent)) return null;
	return 'not-harness-or-rng';
}

export function shouldActivateNucOffline(
	status: NucOfflineStatusSnapshot,
	offlineGraceMs = DEFAULT_NUC_OFFLINE_GRACE_MS
): { active: boolean; reason: string } {
	if (status.role !== 'spoke') return { active: false, reason: 'node-is-not-spoke' };
	if (status.syncConnected) return { active: false, reason: 'primary-hub-connected' };
	if (!status.macsOffline) return { active: false, reason: 'mac-still-online' };
	if (status.lastPullAgeMs < offlineGraceMs)
		return { active: false, reason: 'within-offline-grace' };
	return { active: true, reason: 'primary-hub-and-macs-offline' };
}

function isOverTarget(value: number | null | undefined, target: number): boolean {
	return typeof value === 'number' && value >= target;
}

function isLoadOverLimit(load1m: number | null | undefined, cores: number | null | undefined): boolean {
	return typeof cores === 'number' && cores > 0 && typeof load1m === 'number' && load1m >= cores * LOAD_PER_CORE_LIMIT;
}

export function checkNucLoad(load?: NucLoadSnapshot | null): string | null {
	if (!load) return null;
	if (load.status && load.status !== 'ok') return 'nuc-unhealthy';
	if (isOverTarget(load.cpuPct, load.cpuTargetPct ?? DEFAULT_CPU_TARGET_PCT)) return 'nuc-cpu-high';
	if (isOverTarget(load.ramPct, load.ramTargetPct ?? DEFAULT_RAM_TARGET_PCT)) return 'nuc-ram-high';
	if (isLoadOverLimit(load.load1m, load.cores)) return 'nuc-load-high';
	return null;
}

export function resolveNucOfflineModel(
	status: NucOfflineStatusSnapshot,
	defaultModel = DEFAULT_NUC_OFFLINE_MODEL,
	fallbackModel = FALLBACK_NUC_OFFLINE_MODEL
): string | null {
	if (!status.geminiQuotaHeld) return defaultModel.trim() || DEFAULT_NUC_OFFLINE_MODEL;
	if (!status.codexQuotaHeld) return fallbackModel.trim() || FALLBACK_NUC_OFFLINE_MODEL;
	return null;
}

function itemRejection(item: NucOfflineItem): string | null {
	if (item.deleted) return 'deleted';
	if (item.neverAutoLaunch) return 'never-auto-launch';
	if (item.claimedByLiveRun) return 'claimed-by-live-run';
	if (item.status !== 'open' || item.blocked || item.awaitingAnswer || item.held)
		return 'not-ready';
	return checkNucOfflineItemScope(item);
}

function parseTimestampOrMax(value?: string | null): number {
	if (!value) return Number.MAX_SAFE_INTEGER;
	const parsed = Date.parse(value);
	return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}

function compareCandidates(a: NucOfflineItem, b: NucOfflineItem): number {
	const pa = priorityRank[(a.priority ?? 'normal').toLowerCase()] ?? 2;
	const pb = priorityRank[(b.priority ?? 'normal').toLowerCase()] ?? 2;
	if (pa !== pb) return pa - pb;
	const dueDiff = parseTimestampOrMax(a.due) - parseTimestampOrMax(b.due);
	if (dueDiff !== 0) return dueDiff;
	return parseTimestampOrMax(a.createdAt) - parseTimestampOrMax(b.createdAt);
}

function pickEligibleItems(items: readonly NucOfflineItem[], availableSlots: number) {
	const eligible: NucOfflineItem[] = [];
	const rejected: { id: string; reason: string }[] = [];
	for (const item of [...items].sort(compareCandidates)) {
		const denial = itemRejection(item);
		if (denial) rejected.push({ id: item.id, reason: denial });
		else if (eligible.length < availableSlots) eligible.push(item);
	}
	return { eligible, rejected };
}

export function selectNucOfflineItems(
	items: readonly NucOfflineItem[],
	status: NucOfflineStatusSnapshot,
	config: Partial<NucOfflineWorkerConfig> = {}
): NucOfflineDecision {
	const gate = shouldActivateNucOffline(
		status,
		config.offlineGraceMs ?? DEFAULT_NUC_OFFLINE_GRACE_MS
	);
	if (!gate.active) return { active: false, reason: gate.reason, eligible: [], rejected: [] };
	const loadHold = checkNucLoad(status.nucLoad);
	if (loadHold)
		return { active: true, reason: loadHold, availableSlots: 0, eligible: [], rejected: [] };
	const availableSlots = Math.max(0, (config.maxConcurrent ?? 2) - (status.activeRuns ?? 0));
	if (availableSlots === 0)
		return { active: true, reason: 'at-concurrency-limit', availableSlots: 0, eligible: [], rejected: [] };
	const model = resolveNucOfflineModel(status, config.defaultModel, config.fallbackModel);
	if (!model)
		return { active: true, reason: 'all-models-quota-held', model: null, availableSlots, eligible: [], rejected: [] };
	const picked = pickEligibleItems(items, availableSlots);
	return { active: true, reason: gate.reason, model, availableSlots, ...picked };
}

export function buildNucLaunchPlan(
	item: NucOfflineItem,
	model = DEFAULT_NUC_OFFLINE_MODEL
): NucOfflineLaunchPlan {
	const resolved = model.trim() || DEFAULT_NUC_OFFLINE_MODEL;
	return {
		itemId: item.id,
		model: resolved,
		computer: 'dcnuc3',
		cli: resolved.includes('astra') ? 'codex' : 'agy'
	};
}
