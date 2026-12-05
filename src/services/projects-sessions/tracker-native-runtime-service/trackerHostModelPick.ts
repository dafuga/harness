// @harness-uid u_qfqdniiemw
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerLadderConfig } from '../../../utils/agents-providers/parseTrackerModelSpec.types';
import type {
	TrackerEarlierChoice,
	TrackerModelSelectionOptions
} from '../../../utils/agents-providers/pickTrackerModel.types';
import { pickTrackerModelFromRuns } from '../../../utils/agents-providers/pickTrackerModelFromRuns';
import { pickTrackerModel } from '../../../utils/agents-providers/pickTrackerModel';
import { retryTrackerModel } from '../../../utils/agents-providers/retryTrackerModel';
import { redirectTrackerRung } from '../../../utils/agents-providers/redirectTrackerRung';
import { trackerTaskType } from '../../../utils/agents-providers/trackerTaskType';
import type {
	TrackerDispatchItem,
	TrackerRetryAttempt
} from '../../agents-providers/TrackerDispatcherService.types';
import { canonicalNode } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import { isCloudTarget } from './trackerCloudAdmission';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerHostLaunchConfig } from './nativeTrackerHostEffects.types';
import { trackerRetryEvidence } from './trackerItemModelEvidence';
import { isCodexRateLimitExhausted } from './trackerCodexRateLimits';
import {
	trackerClaudePreferredSince,
	trackerClaudePreferredUntil,
	trackerGeminiPreferredUntil
} from './trackerProviderPreference';
import { trackerTaskTable } from './trackerTaskTable';
import { trackerProviderHold } from './trackerProviderHolds';
import { trackerQuotaRemaining } from './trackerQuotaReading';

/**
 * Model selection and run limits for one host. Unset limits keep the dispatcher's defaults.
 * Launches learn from the same local and replicated attempts that `tracker pick` reads.
 */
export function trackerHostModelPolicy(
	store: TrackerPersistenceService,
	config: TrackerHostLaunchConfig,
	{
		ladderConfig,
		now,
		platform = process.platform
	}: { ladderConfig?: TrackerLadderConfig; now?: () => number; platform?: typeof process.platform }
) {
	const history = new TrackerRunReadRepository(store.database, store.node);
	const items = new TrackerItemReadRepository(store.database, now);
	const { maxRetries, defaultEtaMinutes, stallMinutes, maxRunMinutes } = config;
	const clock = { now: now ?? Date.now, platform };
	const selection = hostSelection(store, config, ladderConfig?.autolaunch, clock);
	// A retry is chosen before its failed attempt is saved, so that attempt joins the history.
	const withEvidence = (
		item: TrackerDispatchItem,
		failing?: TrackerRetryAttempt,
		target?: string
	) => {
		const saved = history.list({ itemId: item.id });
		const notes = items.getStored(item.id).notes_log;
		const resolvedTarget = target ?? item.launch?.target ?? item.computer ?? '';
		const base = selection(resolvedTarget);
		return {
			...base,
			...(isCloudTarget(resolvedTarget)
				? { claudePreferredUntil: new Date((now ?? Date.now)() + 60_000).toISOString() }
				: {}),
			evidence: trackerRetryEvidence(saved, notes, failing)
		};
	};
	return {
		maxRetries,
		defaultEtaMinutes,
		stallMinutes,
		maxRunMinutes,
		taskType: (item: TrackerDispatchItem) => trackerTaskType(item),
		pickModel: (item: TrackerDispatchItem, target?: string) =>
			pickHostModel(item, () => history.finished(), withEvidence(item, undefined, target), target),
		retryModel(item: TrackerDispatchItem, run: TrackerRetryAttempt) {
			const target = item.launch?.target ?? item.computer ?? undefined;
			const pick = retryTrackerModel(item, run, withEvidence(item, run, target));
			return isCloudTarget(target) && pick.cli !== 'claude' ? null : pick;
		},
		redirectPick: (item: TrackerDispatchItem, rung: TrackerEarlierChoice) =>
			redirectHostPick(item, rung, withEvidence(item))
	};
}

function pickHostModel(
	item: TrackerDispatchItem,
	finished: Parameters<typeof pickTrackerModelFromRuns>[1],
	options: TrackerModelSelectionOptions,
	target?: string
) {
	try {
		const pick = pickTrackerModelFromRuns(item, finished, options);
		if (isCloudTarget(target ?? item.launch?.target ?? item.computer) && pick.rung.cli !== 'claude')
			return { error: 'claude-cloud only supports Claude models' };
		return pick;
	} catch {
		return { error: 'Tracker model cannot be selected for this task' };
	}
}

function hostSelection(
	store: TrackerPersistenceService,
	config: TrackerHostLaunchConfig,
	routing: TrackerLadderConfig['autolaunch'],
	{ now, platform }: { now: () => number; platform: typeof process.platform }
) {
	const gemini =
		'managed' in config && config.managed.native?.agy && routing?.gemini?.enabled !== false;
	// Read the policy again for each choice so waiting launches follow the current settings.
	return (target: string): TrackerModelSelectionOptions => {
		const at = now();
		const table = trackerTaskTable(store, routing?.modelStatusFile, at);
		const local = canonicalNode(target, {}) === store.node;
		const geminiPlacement =
			gemini && local
				? localGeminiPlacement(store, table?.defaultGemini, { now: at, platform })
				: undefined;
		const fallback =
			local && !geminiPlacement && !!table?.defaultGemini && claudeFallbackAvailable(store, at);
		return {
			cfg: {
				autolaunch: { ...routing, gemini: { ...routing?.gemini, enabled: !!geminiPlacement } }
			},
			now: at,
			geminiPlacement,
			geminiClaudeFallback: fallback,
			claudePreferredUntil: trackerClaudePreferredUntil(store, at),
			geminiPreferredUntil: trackerGeminiPreferredUntil(store, at),
			geminiPreferredFallback: hostGeminiUnavailable(store, {
				local,
				configured: Boolean(gemini),
				now: at,
				platform
			}),
			codexExhausted: isCodexRateLimitExhausted(store, at),
			claudePreferredSince: trackerClaudePreferredSince(store, at),
			taskTable: table
		};
	};
}

function hostGeminiUnavailable(
	store: TrackerPersistenceService,
	{
		local,
		configured,
		now,
		platform
	}: { local: boolean; configured: boolean; now: number; platform: typeof process.platform }
) {
	if (!local) return false;
	return (
		!configured ||
		Boolean(trackerProviderHold(store, 'gemini', now)) ||
		(platform === 'darwin' && trackerQuotaRemaining('gemini', now) === null)
	);
}

function claudeFallbackAvailable(store: TrackerPersistenceService, at: number) {
	return !!trackerProviderHold(store, 'codex', at) && !trackerProviderHold(store, 'claude', at);
}

/** Due work can transfer before claim. Only the receiving host knows its CLI and usage. */
function localGeminiPlacement(
	store: TrackerPersistenceService,
	defaultGemini: 'neon' | undefined,
	{ now, platform }: { now: number; platform: typeof process.platform }
) {
	if (trackerProviderHold(store, 'gemini', now)) return undefined;
	if (defaultGemini) {
		// Only the Mac app publishes a reading. Elsewhere the launch preflight and quota hold decide.
		const unread = platform === 'darwin' && trackerQuotaRemaining('gemini', now) === null;
		return unread ? undefined : 'neon';
	}
	const low = (provider: 'claude' | 'codex') =>
		Boolean(trackerProviderHold(store, provider, now)) ||
		(trackerQuotaRemaining(provider, now) ?? 100) < 25;
	return low('claude') && low('codex') ? 'overflow' : 'simple';
}

function redirectHostPick(
	item: TrackerDispatchItem,
	rung: TrackerEarlierChoice,
	options: TrackerModelSelectionOptions
) {
	const redirected = redirectTrackerRung(item, rung, options);
	if (redirected || item.model || item.launch?.source === 'recovery') return redirected;
	if (!options.geminiPlacement && rung.cli !== 'gemini') return null;
	const localPick = pickTrackerModel(item, options);
	return localPick.rung.cli === rung.cli ? null : localPick;
}
