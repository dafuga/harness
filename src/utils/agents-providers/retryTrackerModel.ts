// @harness-uid u_gs5pnxnxt4
import type { TrackerModelItem } from './classifyTrackerTask.types';
import { ladderFrom } from './parseTrackerModelSpec';
import type { TrackerModelRung } from './parseTrackerModelSpec.types';
import { pickTrackerModel, trackerSelectionContext } from './pickTrackerModel';
import type { TrackerRetryOptions, TrackerRetryRun } from './pickTrackerModel.types';
import { nextRouteRung } from './preferredClaudeRoute';
import { geminiOverflowPick, geminiOverflowRungs, trackerEscalation } from './trackerEscalation';
import { trackerExplicitModel } from './trackerExplicitModel';
import { trackerModelRoute } from './trackerModelRoute';
import { trackerTaskType } from './trackerTaskType';

/** One rung up after a failed attempt or a lost session; evidence includes that attempt. */
export function retryTrackerModel(
	item: TrackerModelItem,
	run: TrackerRetryRun,
	options: TrackerRetryOptions = {}
): TrackerModelRung {
	const ladder = ladderFrom(options.cfg);
	const context = trackerSelectionContext(item, options);
	const explicit = trackerExplicitModel(item, ladder, context.kind);
	if (explicit) return explicit.rung;
	// Only the item's current pin binds a retry. The failed attempt's own model never does.
	if (item.model) return pickTrackerModel(item, options).rung;
	const gemini = context.claude ? undefined : geminiRetry(ladder, run, options);
	if (gemini) return gemini;
	const next = nextRouteRung(trackerModelRoute(item, ladder, context), run);
	if (trackerTaskType(item) === 'computer-use') return next;
	const escalation = trackerEscalation(options.evidence, {
		ladder,
		cfg: trackerTaskType(item) === 'hard' ? options.cfg : undefined,
		claudeOnly: context.claude
	});
	return escalation?.rung ?? next;
}

function geminiRetry(
	ladder: TrackerModelRung[],
	run: TrackerRetryRun,
	{ evidence, geminiPlacement, taskTable }: TrackerRetryOptions
) {
	if (!/^gemini-4-(?:hydrogen|neon)$/.test(run.model)) return undefined;
	const neonOnly = geminiPlacement === 'neon';
	if (taskTable?.defaultGemini && !neonOnly) return undefined;
	return evidence
		? geminiOverflowPick(ladder, evidence, neonOnly)
		: nextRouteRung({ steps: geminiOverflowRungs(ladder, neonOnly), why: 'Gemini retry' }, run);
}
