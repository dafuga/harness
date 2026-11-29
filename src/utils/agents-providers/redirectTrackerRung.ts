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
import { trackerTaskType } from './trackerTaskType';

/**
 * The replacement for a model chosen earlier (a scheduled pick, a queued retry or a watchdog
 * handoff), or null when that model may still start. An explicit --model replaces any other
 * choice under default routing. Codex-only routing replaces any earlier Claude choice. The Claude
 * preference replaces earlier Codex choices except when named on the item since it began.
 */
export function redirectTrackerRung(
	item: TrackerModelItem,
	choice: TrackerEarlierChoice,
	options: TrackerModelSelectionOptions
): TrackerModelSelection | null {
	if (hasExplicitModel(item)) return explicitRedirect(item, choice, options);
	if (options.codexOnly)
		return choice.cli === 'claude' ? replaced(choice, pickTrackerModel(item, options)) : null;
	const until = activePreferenceEnd(options.claudePreferredUntil, options.now);
	if (!until || choice.cli !== 'codex' || trackerTaskType(item) === 'computer-use') return null;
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
