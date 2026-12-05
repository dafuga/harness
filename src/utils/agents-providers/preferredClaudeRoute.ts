// @harness-uid u_gs5pnxnxt4
import { floorReasons } from './classifyTrackerTask';
import type { TrackerModelItem, TrackerTaskType } from './classifyTrackerTask.types';
import { parseTrackerModelSpec } from './parseTrackerModelSpec';
import type { TrackerTaskTable } from './parseTrackerModelStatus.types';
import type { TrackerLadderConfig, TrackerModelRung } from './parseTrackerModelSpec.types';
import type {
	ClaudeRoute,
	PinReplacementContext,
	TrackerModelSelection,
	TrackerRetryRun,
	TrackerRouteContext
} from './pickTrackerModel.types';
import {
	claudeTaskRoute,
	configuredTaskRoute,
	fixedTaskRoute,
	parseUnpinned
} from './fixedTaskRoute';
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

/** The reason text every run records while the Gemini preference is on. */
export function geminiPreferenceNote(until: string) {
	return `Gemini preferred until ${until}`;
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

/**
 * The route while Daniel prefers Gemini: Neon medium (climbing high, xhigh), falling back to
 * Claude only when Gemini is unavailable on this host or blocked for this task.
 */
export function preferredGeminiRoute(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	restricted: boolean,
	context: TrackerRouteContext = {}
): ClaudeRoute {
	if (context.geminiPreferredFallback) {
		const fallback = preferredClaudeRoute(item, ladder, restricted, context);
		return {
			steps: fallback.steps,
			why: `${fallback.why}; Claude fallback while Gemini is unavailable`
		};
	}
	const steps = ['medium', 'high', 'xhigh'].map((effort) =>
		parseUnpinned(`gemini-4-neon:${effort}`, ladder)
	);
	return { steps, why: 'prefer gemini: Neon medium' };
}

/** A Codex pin saved before a provider preference cannot start, so it takes the preferred rung. */
export function switchedSelection(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	{
		kind,
		until,
		provider = 'claude',
		...context
	}: {
		kind: TrackerModelSelection['kind'];
		until?: string;
		provider?: 'claude' | 'gemini';
	} & TrackerRouteContext
): Omit<TrackerModelSelection, 'taskType'> {
	const restricted = floorReasons(item).length > 0;
	const { steps, why } =
		provider === 'gemini'
			? preferredGeminiRoute(item, ladder, restricted, context)
			: preferredClaudeRoute(item, ladder, restricted, context);
	const [rung] = steps;
	const note = preferenceNote(provider, until);
	return {
		rung: { ...rung, pinned: true },
		kind,
		reason: `named ${item.model}, switched to ${rung.id} ${rung.effort}; ${why}; ${note}`
	};
}

function preferenceNote(provider: 'claude' | 'gemini', until?: string) {
	if (!until) return 'Codex quota exhausted';
	return provider === 'gemini' ? geminiPreferenceNote(until) : claudePreferenceNote(until);
}

/** Past the Codex limit only the model a credits allowance names may still start. */
export function codexRefused(
	{ codexExhausted, codexCreditsModel }: { codexExhausted?: boolean; codexCreditsModel?: string },
	{ cli, model }: { cli: string; model: string }
): boolean {
	return Boolean(codexExhausted) && cli === 'codex' && model !== codexCreditsModel;
}

/** Switch a saved Codex pin when Codex is exhausted or a provider preference replaces it. */
export function switchedPinSelection(
	item: TrackerModelItem,
	rung: TrackerModelRung,
	ladder: TrackerModelRung[],
	context: {
		kind: TrackerModelSelection['kind'];
		preferred?: string;
		geminiPreferred?: string;
		codexExhausted?: boolean;
		codexCreditsModel?: string;
		geminiPreferredFallback?: boolean;
		since?: number;
		cfg?: TrackerRouteContext['cfg'];
		table?: TrackerRouteContext['table'];
	}
) {
	const { kind, preferred, geminiPreferred, cfg, table } = context;
	const until = preferred ?? geminiPreferred;
	const forcedCodex = codexRefused(context, rung);
	if (!forcedCodex && !(until && replacesPin(item, rung, { ...context, ladder }))) return undefined;
	return switchedSelection(item, ladder, {
		kind,
		until,
		provider: preferred ? 'claude' : 'gemini',
		geminiPreferredFallback: context.geminiPreferredFallback,
		cfg,
		table
	});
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
