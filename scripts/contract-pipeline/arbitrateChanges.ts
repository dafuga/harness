// @harness-uid u_h2cj5iwl23
import { arbitrationSchema } from './pipelineSchemas';
import { arbitrationPrompt } from './modelPrompts';
import { publishShapes } from './shapePhase';
import type {
	ChangeRequest,
	Decision,
	IncomingBoundary,
	PipelineRun,
	PublishedShapes
} from './pipeline.types';

export async function arbitrateChanges(
	goal: string,
	input: {
		requests: ChangeRequest[];
		shapes: PublishedShapes;
		peers: Map<string, IncomingBoundary[]>;
	},
	run: PipelineRun
) {
	const { requests, shapes, peers } = input;
	const prompt = arbitrationPrompt(
		goal,
		requests,
		requests.map(({ owner }) => shapes.get(owner) ?? [])
	);
	const { decisions } = await run.call('arbitrate', arbitrationSchema, prompt);
	const approved = checkDecisions(requests, decisions);
	for (const decision of decisions) {
		const request = requests[decision.request];
		run.record({ event: 'arbitration', ...request, decision });
		await run.peer('planner', request.consumer, request.shape.name, decision.reason);
		await run.peer('planner', request.owner, request.shape.name, decision.reason);
	}
	const owners = new Set(approved.map(({ owner }) => owner));
	const republished = await publishShapes(
		new Map([...peers].filter(([owner]) => owners.has(owner))),
		approved,
		run,
		shapes
	);
	return { decisions, shapes: new Map([...shapes, ...republished]) };
}

function checkDecisions(requests: ChangeRequest[], decisions: Decision[]): ChangeRequest[] {
	const undecided = new Set(requests.keys());
	const approvals = new Set<string>();
	const approved: ChangeRequest[] = [];
	for (const { request, approved: accept } of decisions) {
		if (!undecided.delete(request))
			throw new Error('Unknown or duplicate arbitration index: ' + request);
		if (!accept) continue;
		const change = requests[request];
		const key = change.owner + '/' + change.shape.name;
		if (approvals.has(key)) throw new Error('Conflicting approved requests for ' + key);
		approvals.add(key);
		approved.push(change);
	}
	if (undecided.size) throw new Error('Planner omitted decisions: ' + [...undecided].join(', '));
	return approved;
}
