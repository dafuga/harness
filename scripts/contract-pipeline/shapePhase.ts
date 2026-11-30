// @harness-uid u_h2cj5iwl23
import { isDeepStrictEqual } from 'node:util';
import { checkShapes } from './checkDraft';
import { ownerPrompt } from './modelPrompts';
import { ownerShapesSchema } from './pipelineSchemas';
import { findShape } from './peerHandoffs';
import { checkedCall, completeJobs } from './checkedCall';
import type {
	ChangeRequest,
	IncomingBoundary,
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
	const results = [...peers].map(([owner, incoming]) =>
		run.schedule(
			async () =>
				[
					owner,
					await publish(
						incoming,
						{
							approved: changes.filter((change) => change.owner === owner),
							previous: previous.get(owner) ?? []
						},
						run
					)
				] as const,
			false
		)
	);
	return new Map(await completeJobs(results));
}

async function publish(
	incoming: IncomingBoundary[],
	update: { approved: ChangeRequest[]; previous: Shape[] },
	run: PipelineRun
) {
	const owner = incoming[0].owner;
	for (const edge of incoming) await run.peer(edge.consumer, owner, edge.interface, edge.need);
	const prompt = ownerPrompt(run.scope, incoming, update);
	const expected = [...new Set(incoming.map((edge) => edge.interface))];
	const { shapes } = await checkedCall(
		{
			stage: 'shape',
			unit: owner,
			prompt,
			schema: ownerShapesSchema,
			check: (result) => {
				checkShapes(owner, result.shapes, expected);
				checkPublication(result.shapes, update);
			}
		},
		run
	);
	for (const edge of incoming) {
		const shape = findShape(shapes, edge.interface);
		await run.peer(owner, edge.consumer, edge.interface, 'Published ' + JSON.stringify(shape));
	}
	return shapes;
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
