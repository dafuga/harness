// @harness-uid u_gs5pnxnxt4
import type { TrackerModelItem } from './classifyTrackerTask.types';
import { ladderFrom, parseTrackerModelSpec } from './parseTrackerModelSpec';
import type { TrackerModelRung } from './parseTrackerModelSpec.types';
import type { TrackerModelSelection } from './pickTrackerModel.types';
import { trackerPipelineModel, trackerPipelineModelHold, trackerTaskType } from './trackerTaskType';

/** The item's model was named with --model, so it is the operator's own choice. */
export function hasExplicitModel({ model, explicit_model: named }: TrackerModelItem) {
	return Boolean(model) && model === named;
}

/** An explicit --model always wins: no provider preference, floor or climb replaces it. */
export function trackerExplicitModel(
	item: TrackerModelItem,
	ladder: readonly TrackerModelRung[],
	kind: TrackerModelSelection['kind']
) {
	if (!hasExplicitModel(item)) return undefined;
	const rung = parseTrackerModelSpec(item.model!, ladder);
	return { rung, kind, reason: `named on the item (${item.model}); explicit --model wins` };
}

/** The latest item answer is copied from Tracker's decision record, never from notes or a model pin. */
export interface TrackerNeonAnswer {
	answer?: string | null;
	answered_by?: string | null;
	chief_answer?: string | null;
	clocks?: string;
}

export function trackerNeonHighApproved(item: TrackerNeonAnswer & { title?: string | null }) {
	const reviewer = item.answered_by?.split('@')[0]?.trim() ?? '';
	return (
		!item.chief_answer &&
		answerMatchesReviewer(item.clocks) &&
		/^(?:daniel(?: fugere)?|danielfugere)$/i.test(reviewer) &&
		/^(?:I )?approve (?:Neon high|gemini-4-neon:high)(?: for this item)?[.!]?$/i.test(
			item.answer?.trim() ?? ''
		)
	);
}

// A later resolve can stamp a reviewer without writing a new answer.
function answerMatchesReviewer(clocks?: string) {
	if (clocks === undefined) return true;
	const { answer, answered_by } = JSON.parse(clocks) as Record<string, string>;
	return Boolean(answer) && answer === answered_by;
}

export function trackerNeonHighHold(
	{ model, effort }: { model: string; effort?: string | null },
	approved: boolean
): string | null {
	const neon = /^gemini-4-neon(?:[:-](low|medium|high|xhigh|max))?$/i.exec(model);
	if (!neon) return null;
	const level = neon[1]?.toLowerCase() ?? effort?.toLowerCase();
	if (level === 'xhigh' || level === 'max')
		return `gemini-4-neon:${level} is unavailable in Tracker`;
	return level === 'high' && !approved
		? 'gemini-4-neon:high requires Daniel to answer “Approve Neon high” on this Tracker item'
		: null;
}

export function namedTrackerModelHold(item: TrackerNeonAnswer & TrackerModelItem) {
	if (!item.model) return null;
	if (
		!trackerPipelineModel(trackerTaskType(item)) &&
		!/^gemini-4-neon(?:[:-]|$)/i.test(item.model.trim())
	)
		return null;
	try {
		return trackerLaunchModelHold(item, parseTrackerModelSpec(item.model, ladderFrom()));
	} catch (error) {
		if (error instanceof RangeError) return error.message;
		throw error;
	}
}

export function trackerLaunchModelHold(
	item: TrackerNeonAnswer & TrackerModelItem,
	rung: { model: string; effort?: string | null }
) {
	return (
		trackerPipelineModelHold(item, rung.model) ??
		trackerNeonHighHold(rung, trackerNeonHighApproved(item))
	);
}
