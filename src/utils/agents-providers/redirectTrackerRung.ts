// @harness-uid u_gs5pnxnxt4
import type { TrackerModelItem } from './classifyTrackerTask.types';
import { pickTrackerModel, trackerMediaModel } from './pickTrackerModel';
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
 * handoff), or null when that model may still start. Current explicit and media choices
 * precede the Claude preference. That preference respects models named since it began.
 */
export function redirectTrackerRung(
	item: TrackerModelItem,
	choice: TrackerEarlierChoice,
	options: TrackerModelSelectionOptions
): TrackerModelSelection | null {
	if (hasExplicitModel(item)) return redirectChoice(choice, pickTrackerModel(item, options));
	const ladder = ladderFrom(options.cfg);
	const media = trackerMediaModel(item, ladder);
	if (media) return redirectChoice(choice, media);
	const until = activePreferenceEnd(options.claudePreferredUntil, options.now);
	if (!until || choice.cli !== 'codex' || trackerTaskType(item) === 'computer-use') return null;
	const named = { since: options.claudePreferredSince, ladder };
	if (namedDuringPreference(item, choice.model, named)) return null;
	return replaced(choice, pickTrackerModel({ ...item, model: undefined }, options));
}

function redirectChoice(choice: TrackerEarlierChoice, picked: TrackerModelSelection) {
	const { model, effort } = picked.rung;
	const same = model === choice.model && (!choice.effort || choice.effort === effort);
	return same ? null : replaced(choice, picked);
}

function replaced({ model }: TrackerEarlierChoice, picked: TrackerModelSelection) {
	return { ...picked, reason: `${model} replaced; ${picked.reason}` };
}
