// @harness-uid u_kw7hf3onif
import { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { readApprovedBuildDesign } from '../build-design-input/readApprovedBuildDesign';
import { resolveTrackerBuildDesignDecision } from '../build-design-input/resolveTrackerBuildDesignDecision';
import { buildPlanInput } from './buildPlanInput';
import { trackerBuildCall } from './buildTracker';
import type { BuildKind } from './buildStages.types';

/** Bind the command's target to its independently recorded decision and immutable canvas. */
export async function approvedBuildDesign(kind: BuildKind, name: string, root = process.cwd()) {
	const tree = await CommitTreeAdapter.open(root, 'HEAD');
	const input = await buildPlanInput(tree, kind, name);
	if (!input?.approvalItem) return undefined;
	const resolveDecision = (item: string) =>
		resolveTrackerBuildDesignDecision(item, async (id) =>
			JSON.parse(await trackerBuildCall(['show', id, '--json']))
		);
	const design = await readApprovedBuildDesign(root, input.path, resolveDecision, tree.revision);
	return { design, targetUnit: input.buildTargetUnit, sourceRevision: input.sourceRevision };
}
