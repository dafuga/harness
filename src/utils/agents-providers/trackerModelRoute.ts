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
import { preferredClaudeRoute, preferredGeminiRoute, codexRefused } from './preferredClaudeRoute';
import {
	claudeTaskRoute,
	configuredTaskRoute,
	fixedTaskRoute,
	parseUnpinned
} from './fixedTaskRoute';
import { trackerTaskType } from './trackerTaskType';
import { geminiOverflowRungs } from './trackerEscalation';

export const subscriptionRouteReason = 'Subscription allowance order';
export const fixedModuleRouteReason = 'Module job: Haiku medium';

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
	const restricted = context.restrictions.length > 0;
	const type = trackerTaskType(item);
	const allowance = allowanceRoute(item, ladder, type, context.allowanceOrder);
	if (allowance) return allowance;
	const preferredRoute = preferredProviderRoute(item, ladder, restricted, context);
	if (preferredRoute) return preferredRoute;
	const chosen =
		configuredTaskRoute(ladder, type, { cfg: context.cfg, claudeOnly: context.claude }) ??
		fixedTaskRoute(item, ladder, type, context.table);
	const open = chosen && startable(chosen, context);
	if (open) return open;
	return fallbackModelRoute(item, ladder, { type, restricted, context });
}

function allowanceRoute(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	type: TrackerTaskType,
	order: SelectionContext['allowanceOrder']
) {
	if (!order) return undefined;
	if (type === 'module-job')
		return { steps: [{ ...ladder[0], effort: 'medium' }], why: fixedModuleRouteReason };
	if (
		(type === 'simple' || type === 'default' || type === 'hard') &&
		trackerTaskRoute(item) === 'default'
	)
		return subscriptionRoute(item, ladder, type, order);
	return undefined;
}

function subscriptionRoute(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	type: 'simple' | 'default' | 'hard',
	{ partner, codex, claude, gemini }: NonNullable<SelectionContext['allowanceOrder']>
): ClaudeRoute {
	const effort = { simple: 'low', default: 'medium', hard: 'high' }[type];
	const steps = [
		...(partner ? [parseUnpinned(`antigravity-claude-sonnet-5-5:${effort}`, ladder)] : []),
		...(codex ? codexRoute(item, [ladder[3]], type).steps : []),
		...(claude ? claudeTaskRoute(type, ladder, false).steps : []),
		...(gemini ? [parseUnpinned('gemini-4-neon:medium', ladder)] : [])
	];
	return {
		steps: steps.length ? steps : [parseUnpinned('gemini-4-neon:medium', ladder)],
		why: subscriptionRouteReason
	};
}

function preferredProviderRoute(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	restricted: boolean,
	{ preferred, geminiPreferred, geminiPreferredFallback, cfg, table }: SelectionContext
) {
	if (geminiPreferred) {
		const fallback = Boolean(geminiPreferredFallback ?? geminiTaskHold(item));
		return preferredGeminiRoute(item, ladder, restricted, {
			cfg,
			table,
			geminiPreferredFallback: fallback
		});
	}
	return preferred ? preferredClaudeRoute(item, ladder, restricted, { cfg, table }) : undefined;
}

function fallbackModelRoute(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	{
		type,
		restricted,
		context
	}: { type: TrackerTaskType; restricted: boolean; context: SelectionContext }
): ClaudeRoute {
	if (context.claude || (context.geminiClaudeFallback && type !== 'computer-use'))
		return claudeRoute(item, ladder, restricted);
	if (geminiForTask(item, type, context))
		return {
			steps: geminiOverflowRungs(ladder, context.geminiPlacement === 'neon'),
			why: 'Gemini automatic placement'
		};
	const route = type === 'computer-use' ? type : trackerTaskRoute(item);
	const codex = startable(
		codexRoute(item, eligibleLadder(route, ladder, restricted), type),
		context
	);
	if (codex) return codex;
	const fallback = Boolean(context.geminiPreferredFallback ?? geminiTaskHold(item));
	return preferredGeminiRoute(item, ladder, restricted, {
		cfg: context.cfg,
		table: context.table,
		geminiPreferredFallback: fallback
	});
}

/** The route past the Codex limit, without the rungs it refuses; none when its first is refused. */
function startable(route: ClaudeRoute, context: SelectionContext): ClaudeRoute | undefined {
	if (codexRefused(context, route.steps[0])) return undefined;
	return { ...route, steps: route.steps.filter((step) => !codexRefused(context, step)) };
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
