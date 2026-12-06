// @harness-uid u_kw7hf3onif
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { ExpectedCliError } from '../../../core/errors';
import { readApprovedBuildDesign } from '../build-design-input/readApprovedBuildDesign';
import { resolveTrackerBuildDesignDecision } from '../build-design-input/resolveTrackerBuildDesignDecision';
import { buildPlanInput } from './buildPlanInput';
import { trackerBuildCall } from './buildTracker';
import type { BuildKind } from './buildStages.types';

const savedApprovedManifest = z.object({
	decision: z.literal('approved'),
	page: z.string().optional()
});

function savedDesignPath(kind: BuildKind, name: string) {
	return (
		'designs/' +
		(kind === 'page' ? 'pages' : kind + '-designs') +
		'/' +
		encodeURIComponent(name) +
		'.json'
	);
}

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

/** Return the approved saved design path (or approved spec input) when a target already has one. */
export async function savedApprovedDesignPath(
	kind: BuildKind,
	name: string,
	root = process.cwd()
): Promise<string | undefined> {
	const path = savedDesignPath(kind, name);
	const text = await readFile(join(root, path), 'utf8').catch(() => undefined);
	if (text !== undefined) {
		try {
			const parsed = savedApprovedManifest.safeParse(JSON.parse(text));
			if (parsed.success && (!parsed.data.page || parsed.data.page === name)) return path;
		} catch {
			// Fall through to spec lookup if the manifest file is not readable JSON.
		}
	}
	const approved = await approvedBuildDesign(kind, name, root).catch(() => undefined);
	return approved?.design.inputPath;
}

/** Refuse to open or route a new drawing item when an approved design already exists. */
export async function refuseDesignRouteWhenApproved(
	kind: BuildKind,
	name: string,
	root = process.cwd()
): Promise<void> {
	const manifest = await savedApprovedDesignPath(kind, name, root);
	if (!manifest) return;
	const next =
		kind === 'page'
			? ` No published plan was found in this checkout; run \`harness plan page ${name}\` (or switch to the branch with the approved plan) before building.`
			: '';
	throw new ExpectedCliError(
		`${name} already has an approved design (${manifest}), so no new drawing item will be created.${next}`
	);
}
