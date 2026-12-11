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
import { classifyTrackerTask } from '../../../utils/agents-providers/classifyTrackerTask';
import { matchingQualityIncident } from '../../../utils/agents-providers/trackerModelIncident';
import { trackerTaskType } from '../../../utils/agents-providers/trackerTaskType';
import type {
	TrackerDispatchItem,
	TrackerRetryAttempt
} from '../../agents-providers/TrackerDispatcherService.types';
import { canonicalNode } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerHostLaunchConfig } from './nativeTrackerHostEffects.types';
import { trackerRetryEvidence } from './trackerItemModelEvidence';
import { isCodexRateLimitExhausted } from './trackerCodexRateLimits';
import {
	hostGeminiOptions,
	trackerAllowanceOrder,
	trackerClaudePreferredSince,
	trackerClaudePreferredUntil,
	trackerGeminiPreferredUntil
} from './trackerProviderPreference';
import { trackerTaskTable } from './trackerTaskTable';
import { isAntigravityClaude } from '../../../utils/agents-providers/parseTrackerModelSpec';
import type { TrackerHostRoute } from './trackerHostLaunch.types';
import { trackerRouteBackend } from './trackerHostLaunchPort';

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
		platform = process.platform,
		routeFor
	}: {
		ladderConfig?: TrackerLadderConfig;
		now?: () => number;
		platform?: typeof process.platform;
		routeFor?: TrackerHostRoute;
	}
) {
	const history = new TrackerRunReadRepository(store.database, store.node);
	const items = new TrackerItemReadRepository(store.database, now);
	const { maxRetries, defaultEtaMinutes, stallMinutes, maxRunMinutes } = config;
	const selection = hostSelection(store, config, ladderConfig?.autolaunch, {
		now: now ?? Date.now,
		platform
	});
	const withEvidence = (
		item: TrackerDispatchItem,
		failing?: TrackerRetryAttempt,
		target?: string
	) => ({
		...selection(target ?? item.launch?.target ?? '', item, routeFor),
		evidence: trackerRetryEvidence(
			history.list({ itemId: item.id }),
			items.getStored(item.id).notes_log,
			failing
		),
		qualityIncidents: history.incidents()
	});
	return {
		maxRetries,
		defaultEtaMinutes,
		stallMinutes,
		maxRunMinutes,
		taskType: (item: TrackerDispatchItem) => trackerTaskType(item),
		pickModel: (item: TrackerDispatchItem, target?: string) =>
			safePickModel(item, history, withEvidence(item, undefined, target)),
		retryModel: (item: TrackerDispatchItem, run: TrackerRetryAttempt) =>
			safeRetryModel(item, run, withEvidence(item, run)),
		redirectPick: (item: TrackerDispatchItem, rung: TrackerEarlierChoice) =>
			redirectHostPick(item, rung, withEvidence(item))
	};
}

function safePickModel(
	item: TrackerDispatchItem,
	history: TrackerRunReadRepository,
	options: TrackerModelSelectionOptions
) {
	try {
		return pickTrackerModelFromRuns(item, () => history.finished(), options);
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
	return (
		target: string,
		item: TrackerDispatchItem,
		routeFor?: TrackerHostRoute
	): TrackerModelSelectionOptions => {
		const at = now();
		const table = trackerTaskTable(store, routing?.modelStatusFile, at);
		const local = canonicalNode(target, {}) === store.node;
		return {
			allowanceOrder:
				table?.defaultAntigravity && (!target || local)
					? trackerAllowanceOrder(
							store,
							at,
							nativeAntigravityRoute(config, item, { enabled: Boolean(gemini), routeFor })
						)
					: undefined,
			...hostGeminiOptions(store, {
				configured: Boolean(gemini),
				local,
				defaultGemini: table?.defaultGemini,
				routing,
				at,
				platform
			}),
			now: at,
			claudePreferredUntil: trackerClaudePreferredUntil(store, at),
			geminiPreferredUntil: trackerGeminiPreferredUntil(store, at),
			codexExhausted: isCodexRateLimitExhausted(store, at),
			claudePreferredSince: trackerClaudePreferredSince(store, at),
			taskTable: table
		};
	};
}

function safeRetryModel(
	item: TrackerDispatchItem,
	run: TrackerRetryAttempt,
	options: TrackerModelSelectionOptions
) {
	try {
		return retryTrackerModel(item, run, options);
	} catch {
		return null;
	}
}

function redirectHostPick(
	item: TrackerDispatchItem,
	rung: TrackerEarlierChoice,
	options: TrackerModelSelectionOptions
) {
	const redirected = redirectTrackerRung(item, rung, options);
	if (redirected || item.model) return redirected;
	if (matchingQualityIncident(rung, classifyTrackerTask(item), options.qualityIncidents)) {
		const picked = pickTrackerModel(item, options);
		return picked.rung.model === rung.model && picked.rung.effort === rung.effort ? null : picked;
	}
	if (options.allowanceOrder) {
		if (!shouldReplaceAllowancePick(item, rung, options.allowanceOrder)) return null;
		const picked = pickTrackerModel(item, options);
		return picked.rung.model === rung.model ? null : picked;
	}
	return legacyGeminiRedirect(item, rung, options);
}

function legacyGeminiRedirect(
	item: TrackerDispatchItem,
	rung: TrackerEarlierChoice,
	options: TrackerModelSelectionOptions
) {
	if (item.launch?.source === 'recovery') return null;
	if (!options.geminiPlacement && rung.cli !== 'gemini') return null;
	const localPick = pickTrackerModel(item, options);
	return localPick.rung.cli === rung.cli ? null : localPick;
}

function nativeAntigravityRoute(
	config: TrackerHostLaunchConfig,
	item: TrackerDispatchItem,
	{ enabled, routeFor }: { enabled: boolean; routeFor?: TrackerHostRoute }
) {
	if (!enabled || !('managed' in config) || config.managed.native?.egress?.items.includes(item.id))
		return false;
	if (!routeFor) return true;
	const route = routeFor(item);
	return Boolean(route && trackerRouteBackend(route) === 'native');
}

function shouldReplaceAllowancePick(
	item: TrackerDispatchItem,
	rung: TrackerEarlierChoice,
	{ partner, gemini, codex, claude }: NonNullable<TrackerModelSelectionOptions['allowanceOrder']>
) {
	if (item.launch?.source === 'due') return true;
	if (rung.cli === 'gemini') return !(isAntigravityClaude(rung.model) ? partner : gemini);
	return rung.cli === 'codex' ? !codex : !claude;
}
