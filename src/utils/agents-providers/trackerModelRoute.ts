// @harness-uid u_gs5pnxnxt4
import {
	classifyTrackerTask,
	isExplicitlyHard,
	isLightClaudeWork,
	sizeOf,
	solEffort,
	trackerTaskRoute
} from './classifyTrackerTask';
import type {
	TrackerModelItem,
	TrackerTaskRoute,
	TrackerTaskType
} from './classifyTrackerTask.types';
import { solEfforts } from './parseTrackerModelSpec';
import type { TrackerModelRung } from './parseTrackerModelSpec.types';
import type { ClaudeRoute, SelectionContext } from './pickTrackerModel.types';
import { preferredClaudeRoute } from './preferredClaudeRoute';
import { configuredTaskRoute, fixedTaskRoute, parseUnpinned } from './fixedTaskRoute';
import { trackerPipelineModel, trackerTaskType } from './trackerTaskType';
import { geminiOverflowRungs } from './trackerEscalation';
import { trackerNeonHighHold } from './trackerExplicitModel';

export function geminiTaskHold(item: TrackerModelItem, repository?: string): string | null {
	const buildFlexity = [item.project, item.agent, item.title, repository].some((name) =>
		/buildflexity/i.test(name ?? '')
	);
	return buildFlexity && trackerTaskRoute(item) === 'live-deploy'
		? 'Gemini is unavailable for BuildFlexity preprod or production deploys'
		: null;
}

// model-status.md before the reset: the cheapest Claude rung by task type, then Sonnet high, then Opus high.
function claudeRoute(item: TrackerModelItem, ladder: TrackerModelRung[], restricted: boolean) {
	const [haiku, sonnet, , , opus] = ladder;
	const medium = { ...sonnet, effort: 'medium' };
	const high = { ...sonnet, effort: 'high' };
	const top = { ...opus, effort: 'high' };
	const route = trackerTaskRoute(item);
	const kind = classifyTrackerTask(item);
	const plan = (steps: TrackerModelRung[], why: string): ClaudeRoute => ({ steps, why });
	if (isExplicitlyHard(item)) return plan([top], 'explicitly hard: Opus high');
	if (route === 'computer-use') return plan([high, top], 'computer use: Sonnet high');
	if (route === 'visual') return plan([medium, top], 'design: Sonnet medium');
	if (!restricted && isLightClaudeWork(item, kind, sizeOf(item)))
		return plan([haiku, medium, high, top], 'tests, docs and checks: Haiku high');
	if (kind === 'hard') return plan([high, top], 'hard work: Sonnet high');
	return plan([medium, high, top], 'features, fixes, ops and triage: Sonnet medium');
}

// The Codex ids this work may use. A live deploy named another type with --kind stays on Opus.
function eligibleLadder(route: TrackerTaskRoute, ladder: TrackerModelRung[], restricted: boolean) {
	const [, , terra, sol, opus] = ladder;
	switch (route) {
		case 'live-deploy':
			return [opus];
		case 'computer-use':
			return restricted ? [sol] : [terra, sol];
		default:
			return [sol];
	}
}

// Sol climbs through its efforts, starting at the one this kind of work needs.
function codexRoute(item: TrackerModelItem, ids: TrackerModelRung[], type: TrackerTaskType) {
	const kind = type === 'hard' ? 'hard' : classifyTrackerTask(item);
	const first = solEfforts.indexOf(solEffort(kind, sizeOf(item)));
	const steps = ids.flatMap((rung) =>
		rung.id === 'sol' ? solEfforts.slice(first).map((effort) => ({ ...rung, effort })) : [rung]
	);
	return { steps, why: '' };
}

/** The route automatic choices, raised pins and retries climb for this item right now. */
export function trackerModelRoute(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	context: SelectionContext
): ClaudeRoute {
	const { preferred, claude, restrictions, cfg, table, neonHighApproved } = context;
	const restricted = restrictions.length > 0;
	const type = trackerTaskType(item);
	const required = trackerPipelineModel(type);
	if (required) {
		const effort = type === 'contract-sample' ? 'high' : 'medium';
		const rung = parseUnpinned(`${required}:${effort}`, ladder);
		return { steps: [rung], why: `${type}: ${required} ${effort}` };
	}
	if (preferred) return preferredClaudeRoute(item, ladder, restricted, { cfg, table });
	const chosen =
		configuredTaskRoute(ladder, type, { cfg, claudeOnly: claude, neonHighApproved }) ??
		fixedTaskRoute(item, ladder, type, table);
	const fallback = () => fixedTaskRoute(item, ladder, type) ?? ordinaryRoute(item, ladder, context);
	if (chosen) return eligibleTaskRoute(chosen, fallback, neonHighApproved);
	if (!claude && geminiForTask(item, type, context)) {
		const gemini = geminiOverflowRungs(ladder, context.geminiPlacement === 'neon', {
			neonHighApproved,
			neonDefaultEffort: table?.neonDefaultEffort
		});
		const next = fallback().steps.filter((step) => step.id !== 'sol' || step.effort !== 'low');
		return { steps: [...gemini, ...next], why: 'Gemini automatic placement' };
	}
	return fallback();
}

function eligibleTaskRoute(
	route: ClaudeRoute,
	fallback: () => ClaudeRoute,
	neonHighApproved: boolean
) {
	if (trackerNeonHighHold(route.steps[0], neonHighApproved)) return fallback();
	const steps = route.steps.filter((step) => !trackerNeonHighHold(step, neonHighApproved));
	if (steps.at(-1)?.model === 'gemini-4-neon') steps.push(...fallback().steps);
	return { ...route, steps };
}

function ordinaryRoute(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	context: SelectionContext
) {
	const { claude, restrictions, geminiClaudeFallback } = context;
	const restricted = restrictions.length > 0;
	const type = trackerTaskType(item);
	if (claude || (geminiClaudeFallback && type !== 'computer-use'))
		return claudeRoute(item, ladder, restricted);
	const route = type === 'computer-use' ? type : trackerTaskRoute(item);
	return codexRoute(item, eligibleLadder(route, ladder, restricted), type);
}

function geminiForTask(
	item: TrackerModelItem,
	type: TrackerTaskType,
	{ geminiPlacement, restrictions }: SelectionContext
) {
	if (geminiPlacement === 'neon')
		return (
			!restrictions.length &&
			['simple', 'default', 'hard'].includes(type) &&
			trackerTaskRoute(item) === 'default'
		);
	const allowed =
		geminiPlacement === 'overflow' || (geminiPlacement === 'simple' && type === 'simple');
	return (
		allowed &&
		!restrictions.length &&
		type !== 'computer-use' &&
		trackerTaskRoute(item) === 'default'
	);
}
