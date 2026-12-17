// @harness-uid u_ncoffwrkra
import type {
	NucOfflineDecision,
	NucOfflineItem,
	NucOfflineLaunchPlan,
	NucOfflineStatusSnapshot,
	NucOfflineWorkerConfig
} from './nucOfflinePolicy.types';

export const DEFAULT_NUC_OFFLINE_MODEL = 'gemini-4-neon:medium';
export const DEFAULT_NUC_OFFLINE_GRACE_MS = 5 * 60_000;

const forbiddenPattern =
	/\b(buildflexity|bf|harbor|personal|nudge|fluora|stepwise|cruise|novaylo)\b/i;
const allowedProjectPattern = /^(harness|rng(?:[-_][a-z0-9-]+)?)$/i;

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

function itemRejection(item: NucOfflineItem): string | null {
	if (item.status !== 'open' || item.blocked || item.awaitingAnswer) return 'not-ready';
	return checkNucOfflineItemScope(item);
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
	const maxConcurrent = config.maxConcurrent ?? 2;
	const eligible: NucOfflineItem[] = [];
	const rejected: { id: string; reason: string }[] = [];
	for (const item of items) {
		const denial = itemRejection(item);
		if (denial) rejected.push({ id: item.id, reason: denial });
		else if (eligible.length < maxConcurrent) eligible.push(item);
	}
	return { active: true, reason: gate.reason, eligible, rejected };
}

export function buildNucLaunchPlan(
	item: NucOfflineItem,
	model = DEFAULT_NUC_OFFLINE_MODEL
): NucOfflineLaunchPlan {
	return {
		itemId: item.id,
		model: model.trim() || DEFAULT_NUC_OFFLINE_MODEL,
		computer: 'dcnuc3',
		cli: 'agy'
	};
}
