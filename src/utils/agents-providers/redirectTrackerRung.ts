// @harness-uid u_gs5pnxnxt4
import type { TrackerModelItem } from './classifyTrackerTask.types';
import { pickTrackerModel } from './pickTrackerModel';
import type {
	TrackerEarlierChoice,
	TrackerModelSelection,
	TrackerModelSelectionOptions
} from './pickTrackerModel.types';
import { ladderFrom } from './parseTrackerModelSpec';
import { activePreferenceEnd, codexRefused, namedDuringPreference } from './preferredClaudeRoute';
import { hasExplicitModel } from './trackerExplicitModel';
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
	if (hasExplicitModel(item)) return explicitRedirect(item, choice, options);
	if (choice.cli !== 'codex') return null;
	if (codexRefused(options, choice))
		return replaced(choice, pickTrackerModel({ ...item, model: undefined }, options));
	const until =
		activePreferenceEnd(options.claudePreferredUntil, options.now) ??
		activePreferenceEnd(options.geminiPreferredUntil, options.now);
	if (!until || trackerTaskType(item) === 'computer-use') return null;
	const named = { since: options.claudePreferredSince, ladder: ladderFrom(options.cfg) };
	if (namedDuringPreference(item, choice.model, named)) return null;
	return replaced(choice, pickTrackerModel({ ...item, model: undefined }, options));
}

function explicitRedirect(
	item: TrackerModelItem,
	choice: TrackerEarlierChoice,
	options: TrackerModelSelectionOptions
) {
	const picked = pickTrackerModel(item, options);
	const { model, effort } = picked.rung;
	const same = model === choice.model && (!choice.effort || choice.effort === effort);
	return same ? null : replaced(choice, picked);
}

function replaced({ model }: TrackerEarlierChoice, picked: TrackerModelSelection) {
	return { ...picked, reason: `${model} replaced; ${picked.reason}` };
}
