// @harness-uid u_gs5pnxnxt4
import type { TrackerModelItem } from './classifyTrackerTask.types';
import { pickTrackerModel } from './pickTrackerModel';
import type {
	TrackerEarlierChoice,
	TrackerModelSelection,
	TrackerModelSelectionOptions
} from './pickTrackerModel.types';
import { ladderFrom } from './parseTrackerModelSpec';
import { activePreferenceEnd, namedDuringPreference } from './preferredClaudeRoute';
import { hasExplicitModel } from './trackerExplicitModel';
import { trackerDeployItem } from './trackerEmberRoute';
import { trackerTaskType } from './trackerTaskType';

/**
 * The replacement for a model chosen earlier (a scheduled pick, a queued retry or a watchdog
 * handoff), or null when that model may still start. An explicit --model replaces any other
 * choice; otherwise only the Claude preference replaces an earlier Codex one, and never one
 * named on the item since that preference began.
 */
export function redirectTrackerRung(
	item: TrackerModelItem,
	choice: TrackerEarlierChoice,
	options: TrackerModelSelectionOptions
): TrackerModelSelection | null {
	if (options.taskTable?.defaultAstra || options.taskTable?.defaultEmber)
		return pickedRedirect(item, choice, options);
	if (choice.cli === 'muse' && trackerDeployItem(item))
		return pickedRedirect({ ...item, model: choice.model }, choice, options);
	if (hasExplicitModel(item)) return explicitRedirect(item, choice, options);
	if (options.codexExhausted && choice.cli === 'codex')
		return replaced(choice, pickTrackerModel({ ...item, model: undefined }, options));
	return preferenceRedirect(item, choice, options);
}

function pickedRedirect(
	item: TrackerModelItem,
	choice: TrackerEarlierChoice,
	options: TrackerModelSelectionOptions
) {
	const picked = pickTrackerModel(item, options);
	return matchesPick(choice, picked) && choice.effort === picked.rung.effort
		? null
		: replaced(choice, picked);
}

function preferenceRedirect(
	item: TrackerModelItem,
	choice: TrackerEarlierChoice,
	options: TrackerModelSelectionOptions
) {
	const claudeUntil = activePreferenceEnd(options.claudePreferredUntil, options.now);
	const geminiUntil = activePreferenceEnd(options.geminiPreferredUntil, options.now);
	if ((!claudeUntil && !geminiUntil) || trackerTaskType(item) === 'computer-use') return null;
	if (claudeUntil ? choice.cli !== 'codex' : choice.cli === 'gemini') return null;
	const named = { since: options.claudePreferredSince, ladder: ladderFrom(options.cfg) };
	if (namedDuringPreference(item, choice.model, named)) return null;
	const picked = pickTrackerModel({ ...item, model: undefined }, options);
	return picked.rung.cli === choice.cli && picked.rung.model === choice.model
		? null
		: replaced(choice, picked);
}

function explicitRedirect(
	item: TrackerModelItem,
	choice: TrackerEarlierChoice,
	options: TrackerModelSelectionOptions
) {
	const picked = pickTrackerModel(item, options);
	return matchesPick(choice, picked) ? null : replaced(choice, picked);
}

function matchesPick(choice: TrackerEarlierChoice, { rung }: TrackerModelSelection) {
	return (
		rung.cli === choice.cli &&
		rung.model === choice.model &&
		(!choice.effort || choice.effort === rung.effort)
	);
}

function replaced({ model }: TrackerEarlierChoice, picked: TrackerModelSelection) {
	return { ...picked, reason: `${model} replaced; ${picked.reason}` };
}
