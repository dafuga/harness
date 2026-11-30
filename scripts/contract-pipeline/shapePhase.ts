// @harness-uid u_h2cj5iwl23
import { isDeepStrictEqual } from 'node:util';
import { checkShapes } from './checkDraft';
import { ownerBatchPrompt, ownerPrompt } from './modelPrompts';
import { ownerBatchSchema, ownerShapesSchema } from './pipelineSchemas';
import { orderBatch, pipelineBatches } from './pipelinePool';
import { findShape } from './peerHandoffs';
import { checkedCall, completeJobs } from './checkedCall';
import type {
	ChangeRequest,
	IncomingBoundary,
	OwnerWork,
	PipelineRun,
	PublishedShapes,
	Shape
} from './pipeline.types';

export async function publishShapes(
	peers: Map<string, IncomingBoundary[]>,
	changes: ChangeRequest[],
	run: PipelineRun,
	previous: PublishedShapes = new Map()
): Promise<PublishedShapes> {
	const work = [...peers].map(([id, incoming]) => ({
		id,
		incoming,
		approved: changes.filter((change) => change.owner === id),
		previous: previous.get(id) ?? []
	}));
	const groups = pipelineBatches(work, run.parallel);
	const results = await completeJobs(groups.map((group) => publishGroup(group, run)));
	return new Map(results.flat());
}

async function publishGroup(group: OwnerWork[], run: PipelineRun) {
	for (const { incoming, id } of group) {
		for (const edge of incoming)
			run.record({ event: 'connection-requested', from: edge.consumer, to: id, ...edge });
	}
	const output = await run.schedule(
		() =>
			group.length === 1
				? writeShapes(group[0], run).then((shapes) => [shapes])
				: writeOwnerBatch(group, run),
		false
	);
	return completeJobs(
		group.map(async (work, index) => {
			const shapes = output[index];
			await publish(work, shapes, run);
			return [work.id, shapes] as const;
		})
	);
}

async function writeShapes(work: OwnerWork, run: PipelineRun) {
	const { id, incoming, approved, previous } = work;
	const { shapes } = await checkedCall(
		{
			stage: 'shape',
			unit: id,
			prompt: ownerPrompt(run.scope, incoming, { approved, previous }),
			schema: ownerShapesSchema,
			check: (result) => checkOwner(work, result.shapes)
		},
		run
	);
	return shapes;
}

async function writeOwnerBatch(group: OwnerWork[], run: PipelineRun) {
	const ids = group.map(({ id }) => id);
	const { owners } = await checkedCall(
		{
			stage: 'shape',
			unit: ids[0],
			unitCount: ids.length,
			prompt: ownerBatchPrompt(run.scope, group),
			schema: ownerBatchSchema,
			check: ({ owners }) =>
				orderBatch(ids, owners).forEach(({ shapes }, index) => checkOwner(group[index], shapes))
		},
		run
	);
	return orderBatch(ids, owners).map(({ shapes }) => shapes);
}

function checkOwner(work: OwnerWork, shapes: Shape[]) {
	const expected = [...new Set(work.incoming.map((edge) => edge.interface))];
	checkShapes(work.id, shapes, expected);
	checkPublication(shapes, work);
}

async function publish({ incoming, approved, id }: OwnerWork, shapes: Shape[], run: PipelineRun) {
	for (const edge of incoming) {
		const shape = findShape(shapes, edge.interface);
		run.record({ event: 'connection-published', from: id, to: edge.consumer, shape });
		if (approved.some((change) => change.shape.name === shape.name))
			await run.peer(id, edge.consumer, edge.interface, 'Published ' + JSON.stringify(shape));
	}
}

function checkPublication(
	shapes: Shape[],
	{ previous, approved }: { previous: Shape[]; approved: ChangeRequest[] }
) {
	const updates = new Map(approved.map(({ shape }) => [shape.name, shape]));
	for (const old of previous) {
		const shape = updates.get(old.name) ?? old;
		if (!isDeepStrictEqual(findShape(shapes, shape.name), shape))
			throw new Error('Publish this shape exactly: ' + JSON.stringify(shape));
	}
}
