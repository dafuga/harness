// @harness-uid u_gs5pnxnxt4
import { projectOf } from './classifyTrackerTask';
import type { TrackerModelItem, TrackerTaskType } from './classifyTrackerTask.types';
import { parseTrackerModelSpec } from './parseTrackerModelSpec';
import type { TrackerTaskTable } from './parseTrackerModelStatus.types';
import type { TrackerModelRung } from './parseTrackerModelSpec.types';
import type { ClaudeRoute, TrackerRouteContext } from './pickTrackerModel.types';

const plan = (steps: TrackerModelRung[], why: string): ClaudeRoute => ({ steps, why });

function claudeSteps(ladder: TrackerModelRung[]) {
	const [haiku, sonnet, terra, , opus] = ladder;
	const [low, medium, high] = ['low', 'medium', 'high'].map((effort) => ({ ...sonnet, effort }));
	return {
		haiku: { ...haiku, effort: 'medium' },
		low,
		medium,
		high,
		terra,
		top: { ...opus, effort: 'high' }
	};
}

/**
 * The routes that hold with or without a provider preference, with the models model-status.md
 * names for them and these when it names none.
 */
export function fixedTaskRoute(
	item: TrackerModelItem,
	ladder: TrackerModelRung[],
	type: TrackerTaskType,
	table: TrackerTaskTable = {}
): ClaudeRoute | undefined {
	if (type === 'deploy') return deployRoute(item, ladder, table);
	if (type === 'research' || type === 'build') return typedWorkRoute(ladder, type, table[type]);
	if (type !== 'coordinator' && type !== 'design') return undefined;
	const builtIn = { coordinator: 'opus:high', design: 'fable:high' }[type];
	return routeFrom(table[type] ?? builtIn, ladder, type);
}

function typedWorkRoute(ladder: TrackerModelRung[], type: TrackerTaskType, spec = 'haiku:medium') {
	const { haiku, medium, high, top } = claudeSteps(ladder);
	const first = parseUnpinned(spec, ladder);
	const steps = [haiku, medium, high, top];
	const matchingRung = steps.findIndex(
		({ model, effort }) =>
			first.model === model && (first.effort === effort || first.model !== medium.model)
	);
	const retries = steps.slice(matchingRung >= 0 ? matchingRung + 1 : 1);
	return plan([first, ...retries], `${type}: ${first.id} ${first.effort}`);
}

// BuildFlexity deploys stay on one model; other projects' deploys retry on Opus.
function deployRoute(item: TrackerModelItem, ladder: TrackerModelRung[], table: TrackerTaskTable) {
	if (/buildflexity/i.test(projectOf(item) ?? item.title ?? ''))
		return routeFrom(table.deployBuildflexity ?? 'opus:high', ladder, 'deploy');
	return routeFrom(table.deploy ?? 'sonnet:high', ladder, 'deploy', [claudeSteps(ladder).top]);
}

function routeFrom(
	spec: string,
	ladder: TrackerModelRung[],
	type: TrackerTaskType,
	retry: TrackerModelRung[] = []
) {
	const first = parseUnpinned(spec, ladder);
	const name = first.id[0].toUpperCase() + first.id.slice(1);
	const steps = [first, ...retry.filter(({ model }) => model !== first.model)];
	return plan(steps, `${type}: ${name} ${first.effort}`);
}

/** model-status.md's Claude rung for each task type. Later steps are the retry escalation. */
export function claudeTaskRoute(
	type: TrackerTaskType,
	ladder: TrackerModelRung[],
	restricted: boolean
): ClaudeRoute {
	const { haiku, low, medium, high, terra, top } = claudeSteps(ladder);
	if (type === 'computer-use') return plan([terra], 'computer use: Terra');
	if (type === 'hard') return plan([high, top], 'hard work: Sonnet high');
	if (!restricted && type === 'module-job')
		return plan([haiku, medium, high, top], 'module job: Haiku medium');
	if (!restricted && type === 'simple')
		return plan([low, medium, high, top], 'simple work: Sonnet low');
	return plan([medium, high, top], 'default work: Sonnet medium');
}

/** The operator's own route for a task type. Astra is an escalation and never a first choice. */
export function configuredTaskRoute(
	ladder: TrackerModelRung[],
	type: TrackerTaskType,
	{ cfg, claudeOnly }: TrackerRouteContext
): ClaudeRoute | undefined {
	const specs = cfg?.autolaunch?.taskRoutes?.[type] ?? [];
	const named = specs.map((spec) => parseUnpinned(spec, ladder));
	const allowed = named.filter((step) => !claudeOnly || allowedOnClaude(step, type));
	const first = allowed.findIndex(({ model }) => !/astra/i.test(model));
	return first < 0 ? undefined : plan(allowed.slice(first), `${type}: configured route`);
}

function allowedOnClaude({ cli }: TrackerModelRung, type: TrackerTaskType) {
	return cli === 'claude' || type === 'computer-use';
}

export function parseUnpinned(spec: string, ladder: TrackerModelRung[]): TrackerModelRung {
	const rung = parseTrackerModelSpec(spec, ladder);
	delete rung.pinned;
	return rung;
}
