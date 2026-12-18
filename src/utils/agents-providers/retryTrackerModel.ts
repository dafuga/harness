// @harness-uid u_gs5pnxnxt4
import type { TrackerModelItem } from './classifyTrackerTask.types';
import { ladderFrom } from './parseTrackerModelSpec';
import type { TrackerModelRung } from './parseTrackerModelSpec.types';
import { pickTrackerModel, trackerSelectionContext } from './pickTrackerModel';
import type { TrackerRetryOptions, TrackerRetryRun } from './pickTrackerModel.types';
import { nextRouteRung } from './preferredClaudeRoute';
import { geminiOverflowPick, geminiOverflowRungs, trackerEscalation } from './trackerEscalation';
import { trackerExplicitModel } from './trackerExplicitModel';
import {
	fixedModuleRouteReason,
	subscriptionRouteReason,
	trackerModelRoute
} from './trackerModelRoute';
import { trackerEmberRoute } from './trackerEmberRoute';
import { trackerTaskType } from './trackerTaskType';

/** One rung up after a failed attempt or a lost session; evidence includes that attempt. */
export function retryTrackerModel(
	item: TrackerModelItem,
	run: TrackerRetryRun,
	options: TrackerRetryOptions = {}
): TrackerModelRung {
	const ladder = ladderFrom(options.cfg);
	const active = trackerEmberRoute(item, ladder, options, previousAttemptModel(run));
	if (active) return active.rung;
	const context = trackerSelectionContext(item, options);
	const explicit = trackerExplicitModel(item, ladder, context.kind);
	if (explicit) return explicit.rung;
	// Only the item's current pin binds a retry. The failed attempt's own model never does.
	if (item.model) return pickTrackerModel(item, options).rung;
	const plan = trackerModelRoute(item, ladder, context);
	const ordinary = ordinaryRetry(ladder, run, { context, options, plan });
	if (ordinary) return ordinary;
	const next = nextRouteRung(plan, run);
	if (trackerTaskType(item) === 'computer-use') return next;
	const escalation = trackerEscalation(options.evidence, {
		ladder,
		cfg: trackerTaskType(item) === 'hard' ? options.cfg : undefined,
		claudeOnly: context.claude
	});
	return escalation?.rung ?? next;
}

function previousAttemptModel({ model, outcome, lost }: TrackerRetryRun) {
	return outcome === 'abandoned' || lost ? undefined : model;
}

function ordinaryRetry(
	ladder: TrackerModelRung[],
	run: TrackerRetryRun,
	{
		context,
		options,
		plan
	}: {
		context: ReturnType<typeof trackerSelectionContext>;
		options: TrackerRetryOptions;
		plan: ReturnType<typeof trackerModelRoute>;
	}
) {
	if ([subscriptionRouteReason, fixedModuleRouteReason].includes(plan.why))
		return nextRouteRung(plan, run);
	return context.claude ? undefined : geminiRetry(ladder, run, options);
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
