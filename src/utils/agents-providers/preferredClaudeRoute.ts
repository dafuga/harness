// @harness-uid u_gs5pnxnxt4
import { floorReasons } from './classifyTrackerTask';
import type { TrackerModelItem, TrackerTaskType } from './classifyTrackerTask.types';
import { ladderFrom, parseTrackerModelSpec } from './parseTrackerModelSpec';
import type { TrackerTaskTable } from './parseTrackerModelStatus.types';
import type { TrackerLadderConfig, TrackerModelRung } from './parseTrackerModelSpec.types';
import type {
	ClaudeRoute,
	PinReplacementContext,
	TrackerModelSelection,
	TrackerRetryOptions,
	TrackerRetryRun,
	TrackerRouteContext
} from './pickTrackerModel.types';
import { claudeTaskRoute, configuredTaskRoute, fixedTaskRoute } from './fixedTaskRoute';
import { trackerTaskType } from './trackerTaskType';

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
	if (rung.cli !== 'codex' || trackerTaskType(item) === 'computer-use') return false;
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
 * The route while Daniel prefers Claude: the operator's table, then the fixed coordinator,
 * design and deploy rules, then model-status.md's Claude rung. Computer use stays on Terra.
 */
export function preferredClaudeRoute(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	restricted: boolean,
	context: TrackerRouteContext = {}
): ClaudeRoute {
	const type = trackerTaskType(item);
	return (
		configuredTaskRoute(ladder, type, { ...context, claudeOnly: true }) ??
		claudeFixedRoute(item, ladder, type, context.table) ??
		claudeTaskRoute(type, ladder, restricted)
	);
}

// A table row naming a Codex model waits until the preference ends.
function claudeFixedRoute(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	type: TrackerTaskType,
	table?: TrackerTaskTable
) {
	const named = fixedTaskRoute(item, ladder, type, table);
	const claude = named?.steps.every(({ cli }) => cli === 'claude');
	return claude ? named : fixedTaskRoute(item, ladder, type);
}

/** A Codex pin saved before Daniel preferred Claude cannot start, so it takes the work kind's Claude rung. */
export function switchedSelection(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	{
		kind,
		until,
		...context
	}: { kind: TrackerModelSelection['kind']; until: string } & TrackerRouteContext
): Omit<TrackerModelSelection, 'taskType'> {
	const restricted = floorReasons(item).length > 0;
	const { steps, why } = preferredClaudeRoute(item, ladder, restricted, context);
	const [rung] = steps;
	return {
		rung: { ...rung, pinned: true },
		kind,
		reason: `named ${item.model}, switched to ${rung.id} ${rung.effort}; ${why}; ${claudePreferenceNote(until)}`
	};
}

const efforts = ['low', 'medium', 'high', 'xhigh', 'max'];

// A failed rung moves to the next step of its route; an unknown rung restarts at the first.
export function nextRouteRung({ steps }: ClaudeRoute, run: TrackerRetryRun) {
	const id = run.rung === 'sol-xhigh' ? 'sol' : run.rung;
	const exact = steps.findIndex((step) => step.id === id && step.effort === run.effort);
	if (exact >= 0) return steps[Math.min(exact + 1, steps.length - 1)];
	// The same model at an effort the route lacks moves to the next effort above it.
	const ran = efforts.indexOf(run.effort ?? '');
	const above =
		ran < 0 ? undefined : steps.find((s) => s.id === id && efforts.indexOf(s.effort) > ran);
	const last = steps.map((step) => step.id).lastIndexOf(id);
	return above ?? steps[Math.min(last + 1, steps.length - 1)];
}
