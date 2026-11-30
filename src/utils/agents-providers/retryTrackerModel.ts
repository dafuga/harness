// @harness-uid u_gs5pnxnxt4
import { ladderFrom } from './parseTrackerModelSpec';
import type { TrackerModelRung } from './parseTrackerModelSpec.types';
import { pickTrackerModel, trackerSelectionContext } from './pickTrackerModel';
import type {
	ClaudeRoute,
	TrackerModelSelectionItem,
	TrackerRetryOptions,
	TrackerRetryRun
} from './pickTrackerModel.types';
import { nextRouteRung } from './preferredClaudeRoute';
import { geminiOverflowPick, trackerEscalation } from './trackerEscalation';
import { trackerModelRoute } from './trackerModelRoute';
import { permitsTrackerModelEscalation, trackerTaskType } from './trackerTaskType';

/** One rung up after a failed attempt or a lost session; evidence includes that attempt. */
export function retryTrackerModel(
	item: TrackerModelSelectionItem,
	run: TrackerRetryRun,
	options: TrackerRetryOptions = {}
): TrackerModelRung {
	// Only the item's current pin binds a retry. The failed attempt's own model never does.
	if (item.model) return pickTrackerModel(item, options).rung;
	const ladder = ladderFrom(options.cfg);
	const context = trackerSelectionContext(item, options);
	const plan = trackerModelRoute(item, ladder, context);
	if (plan.why === 'Gemini automatic placement' && options.evidence)
		return geminiOverflowPick(plan.steps, options.evidence);
	const next = retryRouteRung(plan, run);
	const type = trackerTaskType(item);
	if (!permitsTrackerModelEscalation(type)) return next;
	const escalation = trackerEscalation(options.evidence, {
		ladder,
		cfg: type === 'hard' ? options.cfg : undefined,
		claudeOnly: context.claude,
		neonHighApproved: context.neonHighApproved
	});
	return escalation?.rung ?? next;
}

function retryRouteRung(plan: ClaudeRoute, run: TrackerRetryRun) {
	const steps =
		run.model === 'gemini-4-neon' && run.effort === 'medium'
			? plan.steps.filter((step) => step.id !== 'sol' || step.effort !== 'low')
			: plan.steps;
	return nextRouteRung({ ...plan, steps }, run);
}
