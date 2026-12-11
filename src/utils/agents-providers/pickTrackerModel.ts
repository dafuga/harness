// @harness-uid u_gs5pnxnxt4
import { ladderFrom, parseTrackerModelSpec } from './parseTrackerModelSpec';
import {
	classifyTrackerTask,
	floorReasons,
	isHarnessModule,
	sizeOf,
	solEffort,
	trackerTaskRoute
} from './classifyTrackerTask';
import {
	activePreferenceEnd,
	claudeOnly,
	claudePreferenceNote,
	geminiPreferenceNote,
	switchedPinSelection
} from './preferredClaudeRoute';
import type {
	TrackerLadderConfig,
	TrackerLearningConfig,
	TrackerModelRung
} from './parseTrackerModelSpec.types';
import type {
	ClaudeRoute,
	TrackerModelHistory,
	PinContext,
	SelectionContext,
	TrackerModelSelection,
	TrackerModelSelectionOptions
} from './pickTrackerModel.types';
import type { TrackerModelItem } from './classifyTrackerTask.types';
import { climbedStep, geminiOverflowPick, trackerEscalation } from './trackerEscalation';
import { guardRouteRung, routeIncidentOptions } from './trackerModelIncident';
import { trackerExplicitModel } from './trackerExplicitModel';
import {
	fixedModuleRouteReason,
	geminiTaskHold,
	subscriptionRouteReason,
	trackerModelRoute
} from './trackerModelRoute';
import { trackerTaskType } from './trackerTaskType';

const resetWindowNote = 'Claude only until the Codex reset, 27 Nov 10:39 Lisbon';

export function trackerSelectionContext(
	item: TrackerModelItem,
	options: TrackerModelSelectionOptions
): SelectionContext {
	const preferred = activePreferenceEnd(options.claudePreferredUntil, options.now);
	const geminiPreferred = activePreferenceEnd(options.geminiPreferredUntil, options.now);
	return {
		allowanceOrder: options.allowanceOrder,
		preferred,
		geminiPreferred,
		geminiPreferredFallback: options.geminiPreferredFallback,
		codexExhausted: options.codexExhausted,
		kind: classifyTrackerTask(item),
		size: sizeOf(item),
		route: trackerTaskRoute(item),
		restrictions: floorReasons(item),
		since: options.claudePreferredSince,
		claude: Boolean(preferred) || claudeOnly(options),
		cfg: options.cfg,
		geminiPlacement: options.geminiPlacement,
		geminiClaudeFallback: options.geminiClaudeFallback,
		table: options.taskTable
	};
}

export function pickTrackerModel(
	item: TrackerModelItem,
	options: TrackerModelSelectionOptions = {}
): TrackerModelSelection {
	const ladder = ladderFrom(options.cfg);
	const context = trackerSelectionContext(item, options);
	const taskType = trackerTaskType(item);
	const selection =
		trackerExplicitModel(item, ladder, context.kind) ??
		(item.model
			? pinnedSelection(item, ladder, context)
			: automaticSelection(item, ladder, context, options));
	const hold = selection.rung.cli === 'gemini' ? geminiTaskHold(item) : null;
	if (hold) throw new RangeError(hold);
	return { ...selection, taskType };
}

function pinnedSelection(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	context: SelectionContext
) {
	const { kind, size } = context;
	const rung = parseTrackerModelSpec(item.model ?? '', ladder);
	const switched = switchedPinSelection(item, rung, ladder, {
		...context,
		geminiPreferredFallback: Boolean(context.geminiPreferredFallback ?? geminiTaskHold(item))
	});
	if (switched) return switched;
	const raised = raisedPinReason(item, rung, context);
	if (!raised) return { rung, kind, reason: `named on the item (${item.model})` };
	const replacement = trackerModelRoute(item, ladder, {
		...context,
		restrictions: [raised]
	}).steps[0];
	const name = { opus: 'Opus', sonnet: 'Sonnet' }[replacement.id] ?? 'Sol';
	const effort = replacement.id === 'sol' ? solEffort(kind, size) : replacement.effort;
	return {
		rung: { ...replacement, effort, pinned: true },
		kind,
		reason: `named ${item.model}, raised to ${name} (${raised})`
	};
}

function automaticSelection(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	context: SelectionContext,
	{ cfg, history, evidence, qualityIncidents }: TrackerModelSelectionOptions
) {
	const { kind, size, claude, preferred, geminiPreferred } = context;
	const plan = trackerModelRoute(item, ladder, context);
	const opts = routeIncidentOptions(ladder, plan.steps, context, qualityIncidents);
	if (plan.why === 'Gemini automatic placement') {
		const overflow = geminiOverflowPick(ladder, evidence, context.geminiPlacement === 'neon');
		const guarded = guardRouteRung(plan.steps, overflow, opts);
		return { rung: guarded.rung, kind, reason: [plan.why, guarded.why].filter(Boolean).join('; ') };
	}
	if ([subscriptionRouteReason, fixedModuleRouteReason].includes(plan.why)) {
		const guarded = guardRouteRung(plan.steps, climbedStep(plan.steps, evidence), opts);
		const why = [`${kind}/${size}: ${guarded.rung.id}. ${plan.why}`, guarded.why];
		return { rung: guarded.rung, kind, reason: why.filter(Boolean).join('; ') };
	}
	const learned =
		preferred || geminiPreferred
			? { index: 0, why: [] }
			: adjustByHistory(plan.steps, history, cfg);
	const climbed = climbedStep(plan.steps, evidence);
	const notes = climbed > learned.index ? ['climbed past failed attempts on this item'] : [];
	const escalation = automaticEscalation(item, ladder, context, { cfg, evidence });
	const start = escalation?.rung ?? Math.max(learned.index, climbed);
	const final = guardRouteRung(plan.steps, start, opts);
	const label = claude ? `${final.rung.id} ${final.rung.effort}` : final.rung.id;
	const why = [...learned.why, ...notes, escalation?.why, final.why];
	const parts = [`${kind}/${size}: ${label}`, ...routeNotes(plan, context), ...why];
	return { rung: { ...final.rung }, kind, reason: parts.filter(Boolean).join('; ') };
}

function automaticEscalation(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	{ claude }: SelectionContext,
	{ cfg, evidence }: Pick<TrackerModelSelectionOptions, 'cfg' | 'evidence'>
) {
	const type = trackerTaskType(item);
	return ['computer-use', 'deploy'].includes(type)
		? undefined
		: trackerEscalation(evidence, {
				ladder,
				cfg: type === 'hard' ? cfg : undefined,
				claudeOnly: claude
			});
}

function routeNotes(
	{ why }: ClaudeRoute,
	{ claude, preferred, geminiPreferred, geminiClaudeFallback }: SelectionContext
) {
	if (geminiPreferred) return [why, geminiPreferenceNote(geminiPreferred)];
	if (preferred) return [why, claudePreferenceNote(preferred)];
	if (geminiClaudeFallback) return [why, 'Claude fallback while Gemini and Codex are unavailable'];
	return [why, claude ? resetWindowNote : ''];
}

function raisedPinReason(
	item: TrackerModelItem,
	rung: TrackerModelRung,
	{ route, restrictions, claude }: PinContext
) {
	const haiku = /haiku/i.test(`${rung.id} ${rung.model}`);
	if (haiku || rung.id === 'luna') {
		if (restrictions.length) return restrictions.join(', ');
		if (route === 'live-deploy') return 'preprod or production deployment';
	}
	// Before the Codex reset Haiku is a normal choice for tests, docs and checks.
	if (!claude && haiku && route !== 'visual' && !isHarnessModule(item))
		return 'Haiku is reserved for visual and Harness module work';
	return null;
}

function adjustByHistory(
	ladder: readonly TrackerModelRung[],
	history?: TrackerModelHistory,
	cfg?: TrackerLadderConfig
) {
	const why: string[] = [];
	let index = 0;
	for (;;) {
		const { id } = ladder[index];
		// Further efforts of the same model share its record, so learning moves to the next model.
		const next = ladder.findIndex((step, at) => at > index && step.id !== id);
		const poor = next < 0 ? undefined : poorSuccess(history?.[id], cfg?.autolaunch?.learning);
		if (poor === undefined) break;
		why.push(`${id} succeeded ${Math.round(poor * 100)}% on similar tasks`);
		index = next;
	}
	return { index, why };
}

function poorSuccess(
	counts: TrackerModelHistory[string],
	{ minSamples = 3, upBelow = 0.5 }: TrackerLearningConfig = {}
) {
	if (!counts || counts.ok + counts.fail < minSamples) return undefined;
	const rate = counts.ok / (counts.ok + counts.fail);
	return rate < upBelow ? rate : undefined;
}
