// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { canvasManifest } from '../../../../packages/reports/src/utils/planning-collaboration/canvasManifest';
import { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { ExpectedCliError } from '../../../core/errors';
import { resolveTrackerBuildDesignDecision } from '../build-design-input/resolveTrackerBuildDesignDecision';
import { trackerBuildCall } from './buildTracker';
import type { BuildOptions } from './buildStages.types';
import type { BuildDesignDecision } from '../build-design-input/readApprovedBuildDesign.types';
import type { ApprovedPins } from './pageDesignManifest.types';

const shownItem = z.object({ id: z.string() });

/** The canvas `harness design <kind> <name>` draws a target into: its name in kebab case. */
export function drawnCanvasName(name: string): string {
	return name
		.replace(/([a-z0-9])([A-Z])/g, '$1-$2')
		.replace(/[^A-Za-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')
		.toLowerCase();
}

/** The review a tracker item holds, asked by its full id or the start of it. */
async function trackerReview(given: string): Promise<BuildDesignDecision | null> {
	if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(given))
		throw new ExpectedCliError('--from takes the tracker item of the design review.');
	const shown: unknown = JSON.parse(await trackerBuildCall(['show', given, '--json']));
	const parsed = shownItem.safeParse(shown);
	const item = parsed.success && parsed.data.id.startsWith(given) ? parsed.data.id : given;
	return resolveTrackerBuildDesignDecision(item, () => shown);
}

/** Each artboard of the reviewed canvas with its blob, refused when HEAD holds other bytes. */
async function approvedBytes(
	root: string,
	revision: string,
	prefix: string,
	head: { revision: string; files: Map<string, string> }
): Promise<{ path: string; blob: string }[]> {
	const reviewed = await CommitTreeAdapter.open(root, revision);
	const approved = new Map((await reviewed.list()).map((entry) => [entry.path, entry.hash]));
	const boards = canvasManifest(await reviewed.read(prefix + 'canvas.json')).artboards;
	return boards.map(({ file }) => {
		const path = prefix + file;
		const blob = approved.get(path);
		if (!blob || head.files.get(path) !== blob)
			throw new ExpectedCliError(`Artboard bytes do not match at ${head.revision}: ${path}`);
		return { path, blob };
	});
}

/**
 * The approval of a target that `harness design <kind> <name>` drew. Its canvas is named after it,
 * so only the tracker item of the review has to be told: `--from`, or the item of the session.
 * Undefined leaves the target to its saved design or to a new request. `saved` says a design is
 * already saved, `--goal` that a new one is asked: without either, a missing approval is refused.
 */
export async function approvedDrawnDesign(
	root: string,
	name: string,
	options: Pick<BuildOptions, 'from' | 'goal'>,
	saved: boolean
): Promise<ApprovedPins | undefined> {
	const canvas = drawnCanvasName(name);
	const prefix = 'designs/' + canvas + '/';
	const head = await CommitTreeAdapter.open(root, 'HEAD');
	const current = new Map((await head.list()).map((entry) => [entry.path, entry.hash]));
	if (!current.has(prefix + 'canvas.json')) return undefined;
	const given = options.from ?? process.env.TRACKER_ITEM_ID;
	const review = given ? await trackerReview(given) : null;
	if (review?.decision !== 'approved' || review.canvas !== canvas) {
		if (options.goal || saved) return undefined;
		throw new ExpectedCliError(
			given
				? 'The tracker decision does not approve this item and canvas.'
				: `designs/${canvas} is drawn but not saved. Name the tracker item of its review: --from <item>.`
		);
	}
	const artboards = await approvedBytes(root, review.revision, prefix, {
		revision: head.revision,
		files: current
	});
	return {
		item: review.item,
		canvas,
		artboards,
		decision: review.decision,
		reviewedRevision: review.revision
	};
}
