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
	replacesPin,
	activePreferenceEnd,
	claudeOnly,
	claudePreferenceNote,
	switchedSelection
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
import { climbedStep, trackerEscalation } from './trackerEscalation';
import { trackerExplicitModel } from './trackerExplicitModel';
import { trackerModelRoute } from './trackerModelRoute';
import { trackerTaskType } from './trackerTaskType';

const resetWindowNote = 'Claude only until the Codex reset, 27 Nov 10:39 Lisbon';

const mediaName = [
	'(?:qa|video|recorded)[ -]walkthroughs?',
	'(?:screen|app|browser)[ -]recordings?',
	'(?:qa|demo|walkthrough|training|tutorial)[ -]videos?',
	'video evidence'
].join('|');
const mediaTitle = new RegExp(
	String.raw`^(?:[\w./-]+:?\s+)?(?:${mediaName})\b` +
		String.raw`(?:$|\s+(?:for|of|showing|must be)\b|:(?!\s*(?:fix|remove|refactor|update|build|debug|add|investigate)\b))`,
	'i'
);
const mediaRerecord = new RegExp(String.raw`\b(?:${mediaName})\s+re[- ]record(?:ing)?\b`, 'i');
const mediaRequest = new RegExp(
	String.raw`(?<!\bnot )(?<!\bnever )(?<!\bdon't )\b` +
		String.raw`(?:(?:re[- ]?)?(?:record|capture|film|produce|deliver|publish|post|upload|share|attach|create|make|send|provide)|then(?=\s+(?:a|an|the)\b))` +
		String.raw`\s+(?:[\w–-]+\s+){0,7}(?:${mediaName}|videos?|recordings?)\b` +
		String.raw`(?!\s+(?:generator|recorder|pipeline|runner|feature|support|metadata|frames?)\b)`,
	'i'
);

/** The unattended media route replaces old automatic choices and high-effort Sol pins. */
export function trackerMediaModel(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	explicit?: TrackerModelRung
): TrackerModelSelection | null {
	if (explicit && (explicit.id !== 'sol' || !/^(?:x)?high$/.test(explicit.effort ?? '')))
		return null;
	const title = item.title?.trim() ?? '';
	const requested = [title, item.notes, item.brief].some((text) => mediaRequest.test(text ?? ''));
	if (!requested && !mediaTitle.test(title) && !mediaRerecord.test(title)) return null;
	const [, sonnet] = ladder;
	return {
		rung: sonnet,
		kind: classifyTrackerTask(item),
		taskType: trackerTaskType(item),
		reason: 'media deliverable requires Claude Sonnet 5.5'
	};
}

/** Everything a route depends on, read once for a pick, a retry or a redirect. */
export function trackerSelectionContext(
	item: TrackerModelItem,
	options: TrackerModelSelectionOptions
): SelectionContext {
	const preferred = activePreferenceEnd(options.claudePreferredUntil, options.now);
	return {
		preferred,
		kind: classifyTrackerTask(item),
		size: sizeOf(item),
		route: trackerTaskRoute(item),
		restrictions: floorReasons(item),
		since: options.claudePreferredSince,
		claude: Boolean(preferred) || claudeOnly(options),
		cfg: options.cfg,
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
	const explicit = trackerExplicitModel(item, ladder, context.kind);
	const selection =
		trackerMediaModel(item, ladder, explicit?.rung) ??
		explicit ??
		(item.model
			? pinnedSelection(item, ladder, context)
			: automaticSelection(item, ladder, context, options));
	return { ...selection, taskType };
}

// A model saved on the item before --model choices were recorded.
function pinnedSelection(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	context: SelectionContext
) {
	const { kind, size, preferred, cfg, table } = context;
	const rung = parseTrackerModelSpec(item.model ?? '', ladder);
	if (preferred && replacesPin(item, rung, { ...context, ladder }))
		return switchedSelection(item, ladder, { kind, until: preferred, cfg, table });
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
	{ cfg, history, evidence }: TrackerModelSelectionOptions
) {
	const { kind, size, claude, preferred } = context;
	const plan = trackerModelRoute(item, ladder, context);
	const learned = preferred ? { index: 0, why: [] } : adjustByHistory(plan.steps, history, cfg);
	const climbed = climbedStep(plan.steps, evidence);
	const step = plan.steps[Math.max(learned.index, climbed)];
	const notes = climbed > learned.index ? ['climbed past failed attempts on this item'] : [];
	const escalation =
		trackerTaskType(item) === 'computer-use'
			? undefined
			: trackerEscalation(evidence, { ladder, cfg, claudeOnly: claude });
	const rung = escalation?.rung ?? step;
	const label = claude ? `${rung.id} ${rung.effort}` : rung.id;
	const why = [...learned.why, ...notes, escalation?.why];
	return {
		rung: { ...rung },
		kind,
		reason: [`${kind}/${size}: ${label}`, ...routeNotes(plan, context), ...why]
			.filter(Boolean)
			.join('; ')
	};
}

function routeNotes({ why }: ClaudeRoute, { claude, preferred }: SelectionContext) {
	if (preferred) return [why, claudePreferenceNote(preferred)];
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

// Automatic selection starts at its eligibility floor. Learning can only move up.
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

/** The success rate that is low enough to move up, if there are enough samples to say so. */
function poorSuccess(
	counts: TrackerModelHistory[string],
	{ minSamples = 3, upBelow = 0.5 }: TrackerLearningConfig = {}
) {
	if (!counts || counts.ok + counts.fail < minSamples) return undefined;
	const rate = counts.ok / (counts.ok + counts.fail);
	return rate < upBelow ? rate : undefined;
}
