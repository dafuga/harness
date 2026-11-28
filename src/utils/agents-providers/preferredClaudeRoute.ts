// @harness-uid u_gs5pnxnxt4
import {
	classifyTrackerTask,
	floorReasons,
	isExplicitlyHard,
	isHarnessModule,
	isLightClaudeWork,
	sizeOf,
	trackerTaskRoute
} from './classifyTrackerTask';
import { ladderFrom, parseTrackerModelSpec } from './parseTrackerModelSpec';
import type { TrackerModelItem } from './classifyTrackerTask.types';
import type { TrackerLadderConfig, TrackerModelRung } from './parseTrackerModelSpec.types';
import type {
	ClaudeRoute,
	PinReplacementContext,
	PreferredSelectionContext,
	TrackerModelSelection,
	TrackerRetryOptions,
	TrackerRetryRun
} from './pickTrackerModel.types';

const codexResetAt = Date.parse('2026-11-27T10:39:00Z');

/** The earlier Claude-only window that ran until the Codex reset, or as the config sets it. */
export function claudeOnly({ cfg, now }: { cfg?: TrackerLadderConfig; now?: number }) {
	const until = Date.parse(cfg?.autolaunch?.claudeOnlyUntil ?? '');
	return (now ?? Date.now()) < (Number.isNaN(until) ? codexResetAt : until);
}

/** The reason text every run records while the provider preference is on. */
export function claudePreferenceNote(until: string) {
	return `Claude only until ${until}`;
}

/** The preference's end while it is still in the future. */
export function activePreferenceEnd(until: string | null | undefined, now: number = Date.now()) {
	return until && now < Date.parse(until) ? until : undefined;
}

/**
 * Whether the item itself names this model and was given it after the preference began. That is a
 * choice for this task, so it wins over the preference; older saved models do not.
 */
export function namedDuringPreference(
	item: TrackerModelItem,
	model: string,
	{ since, ladder }: { since?: number; ladder: TrackerModelRung[] }
) {
	if (!item.model || since === undefined || (item.modelNamedAt ?? -Infinity) < since) return false;
	return parseTrackerModelSpec(item.model, ladder).model === model;
}

/** The preference replaces a Codex pin unless it is computer use or was named for this task. */
export function replacesPin(
	item: TrackerModelItem,
	rung: TrackerModelRung,
	context: PinReplacementContext
) {
	if (rung.cli !== 'codex' || context.route === 'computer-use') return false;
	return !namedDuringPreference(item, rung.model, context);
}

/** A run's own pin counts as named for this task only while the item itself still names it. */
export function pinnedRunItem(
	item: TrackerModelItem,
	run: TrackerRetryRun,
	options: TrackerRetryOptions
) {
	const context = { since: options.claudePreferredSince, ladder: ladderFrom(options.cfg) };
	const named = namedDuringPreference(item, run.model, context);
	const modelNamedAt = named ? item.modelNamedAt : undefined;
	return { ...item, model: `${run.model}:${run.effort ?? ''}`, modelNamedAt };
}

/**
 * model-status.md's Claude rung for each work kind while Daniel prefers Claude. Deploys keep
 * their model and computer use stays on Terra. Later steps are the retry escalation.
 */
export function preferredClaudeRoute(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	restricted: boolean
): ClaudeRoute {
	const [haiku, sonnet, terra, , opus] = ladder;
	const [low, medium, high] = ['low', 'medium', 'high'].map((effort) => ({ ...sonnet, effort }));
	const top = { ...opus, effort: 'high' };
	const plan = (steps: TrackerModelRung[], why: string): ClaudeRoute => ({ steps, why });
	const route = trackerTaskRoute(item);
	const kind = classifyTrackerTask(item);
	if (route === 'live-deploy') return plan([top], 'deploy: Opus high');
	if (route === 'computer-use') return plan([terra], 'computer use: Terra');
	if (kind === 'hard' || isExplicitlyHard(item)) return plan([high, top], 'hard work: Sonnet high');
	if (!restricted && isHarnessModule(item))
		return plan([{ ...haiku, effort: 'medium' }, medium, high, top], 'module job: Haiku medium');
	if (!restricted && route === 'default' && isLightClaudeWork(item, kind, sizeOf(item)))
		return plan([low, medium, high, top], 'simple work: Sonnet low');
	return plan([medium, high, top], 'default work: Sonnet medium');
}

/** A Codex pin saved before Daniel preferred Claude cannot start, so it takes the work kind's Claude rung. */
export function switchedSelection(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	{ kind, until }: { kind: TrackerModelSelection['kind']; until: string }
): TrackerModelSelection {
	const { steps, why } = preferredClaudeRoute(item, ladder, floorReasons(item).length > 0);
	const [rung] = steps;
	return {
		rung: { ...rung, pinned: true },
		kind,
		reason: `named ${item.model}, switched to ${rung.id} ${rung.effort}; ${why}; ${claudePreferenceNote(until)}`
	};
}

export function preferredSelection(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	context: PreferredSelectionContext
): TrackerModelSelection {
	const { steps, why } = preferredClaudeRoute(item, ladder, context.restrictions.length > 0);
	const [rung] = steps;
	return {
		rung,
		kind: context.kind,
		reason: `${context.kind}/${context.size}: ${rung.id} ${rung.effort}; ${why}; ${claudePreferenceNote(context.preferred)}`
	};
}

// A failed Claude rung moves to the next step of its route; an unknown rung restarts at the first.
export function nextClaudeRung(route: ClaudeRoute, run: TrackerRetryRun) {
	const { steps } = route;
	const exact = steps.findIndex((step) => step.id === run.rung && step.effort === run.effort);
	const found = exact >= 0 ? exact : steps.map(({ id }) => id).lastIndexOf(run.rung);
	return steps[Math.min(found + 1, steps.length - 1)];
}
