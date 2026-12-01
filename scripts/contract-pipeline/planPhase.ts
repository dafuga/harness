// @harness-uid u_h2cj5iwl23
import { retryTimedModel } from './checkedCall';
import { incomingBoundaries } from './peerHandoffs';
import { compactPlanPrompt, planPrompt } from './modelPrompts';
import { compactPlanSchema, moduleMapSchema } from './pipelineSchemas';
import { publishShapes } from './shapePhase';
import { retainExternalBoundaries, validateMap } from './validateMap';
import type { ModuleMap, PipelineRun, PublishedShapes } from './pipeline.types';

export async function planContracts(
	run: PipelineRun,
	goal: string,
	streaming: boolean
): Promise<{ map: ModuleMap; shapes?: PublishedShapes }> {
	if (!streaming) {
		const proposed = await retryTimedModel(run, 'plan', () =>
			run.call('plan', moduleMapSchema, planPrompt(run.scope, goal))
		);
		return { map: retainExternalBoundaries(proposed, run.scope) };
	}
	const graph = registeredGraph(run);
	const ordered = validateMap(graph, run.scope);
	const proposed = retryTimedModel(run, 'plan', () =>
		run.call('plan', compactPlanSchema, compactPlanPrompt(run.scope, goal))
	);
	const shapes = publishShapes(incomingBoundaries(ordered), [], run);
	const [roles, owners] = await Promise.allSettled([proposed, shapes]);
	if (roles.status === 'rejected') throw roles.reason;
	if (owners.status === 'rejected') throw owners.reason;
	const byOrdinal = new Map(
		roles.value.roles.map(({ ordinal, responsibility }) => [ordinal, responsibility])
	);
	if (roles.value.roles.length !== graph.modules.length || byOrdinal.size !== graph.modules.length)
		throw new Error('Sonnet role map must cover every roster ordinal exactly once.');
	const modules = graph.modules.map((unit, ordinal) => {
		const responsibility = byOrdinal.get(ordinal);
		if (!responsibility) throw new Error('Sonnet role map omitted roster ordinal ' + ordinal);
		return { ...unit, responsibility };
	});
	return { map: { modules }, shapes: owners.value };
}

function registeredGraph(run: PipelineRun): ModuleMap {
	return retainExternalBoundaries(
		{
			modules: run.scope.units.map(({ id }) => ({ id, responsibility: id, dependencies: [] }))
		},
		run.scope,
		true
	);
}
