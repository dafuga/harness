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
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerHostLaunchConfig } from './nativeTrackerHostEffects.types';
import { trackerRetryEvidence } from './trackerItemModelEvidence';
import {
	trackerClaudePreferredSince,
	trackerClaudePreferredUntil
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
	{ ladderConfig, now }: { ladderConfig?: TrackerLadderConfig; now?: () => number }
) {
	const history = new TrackerRunReadRepository(store.database, store.node);
	const items = new TrackerItemReadRepository(store.database, now);
	const { maxRetries, defaultEtaMinutes, stallMinutes, maxRunMinutes } = config;
	const routing = ladderConfig?.autolaunch;
	const gemini = Boolean(
		'managed' in config && config.managed.native?.agy && routing?.gemini?.enabled !== false
	);
	// Read on every choice: the operator can turn the preference on or off while launches wait.
	const selection = (item: TrackerDispatchItem): TrackerModelSelectionOptions => {
		const at = now?.() ?? Date.now();
		const geminiPlacement = gemini ? localGeminiPlacement(store, item, at) : undefined;
		return {
			cfg: {
				autolaunch: { ...routing, gemini: { ...routing?.gemini, enabled: !!geminiPlacement } }
			},
			now: at,
			geminiPlacement,
			claudePreferredUntil: trackerClaudePreferredUntil(store, at),
			claudePreferredSince: trackerClaudePreferredSince(store, at),
			taskTable: trackerTaskTable(store, ladderConfig?.autolaunch?.modelStatusFile, at)
		};
	};
	// A retry is chosen before its failed attempt is saved, so that attempt joins the history.
	const withEvidence = (item: TrackerDispatchItem, failing?: TrackerRetryAttempt) => {
		const saved = history.list({ itemId: item.id });
		const notes = items.getStored(item.id).notes_log;
		return { ...selection(item), evidence: trackerRetryEvidence(saved, notes, failing) };
	};
	return {
		maxRetries,
		defaultEtaMinutes,
		stallMinutes,
		maxRunMinutes,
		taskType: (item: TrackerDispatchItem) => trackerTaskType(item),
		pickModel(item: TrackerDispatchItem) {
			try {
				return pickTrackerModelFromRuns(item, () => history.finished(), withEvidence(item));
			} catch {
				return { error: 'Tracker model cannot be selected for this task' };
			}
		},
		retryModel: (item: TrackerDispatchItem, run: TrackerRetryAttempt) =>
			retryTrackerModel(item, run, withEvidence(item, run)),
		redirectPick: (item: TrackerDispatchItem, rung: TrackerEarlierChoice) =>
			redirectHostPick(item, rung, withEvidence(item))
	};
}

/** Due work can transfer before claim. Only the receiving host knows its CLI and usage. */
function localGeminiPlacement(
	store: TrackerPersistenceService,
	item: TrackerDispatchItem,
	now: number
) {
	if (!item.launch) return undefined;
	const { target } = item.launch;
	if (target && canonicalNode(target, {}) !== store.node) return undefined;
	if (trackerProviderHold(store, 'gemini', now)) return undefined;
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
	if (redirected || item.model || item.launch?.source !== 'due') return redirected;
	if (!options.geminiPlacement || rung.cli === 'gemini') return null;
	const localPick = pickTrackerModel(item, options);
	return localPick.rung.cli === 'gemini' ? localPick : null;
}
