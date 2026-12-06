// @harness-uid u_kw7hf3onif
import { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { ExpectedCliError } from '../../../core/errors';
import {
	canvasManifest,
	designsRoot
} from '../../../../packages/reports/src/utils/planning-collaboration/canvasManifest';
import { savePageDesign } from './pageDesignManifest';

/** Open a committed design revision, fetching `design/<canvas>-<commit>` from origin if needed. */
export async function openDesignCommit(root: string, canvas: string, commit: string) {
	let tree = await CommitTreeAdapter.open(root, commit).catch(() => undefined);
	if (!tree) {
		await new GitAdapter(root).attempt([
			'fetch',
			'--quiet',
			'origin',
			`design/${canvas}-${commit}`
		]);
		tree = await CommitTreeAdapter.open(root, commit).catch(() => undefined);
	}
	return tree;
}

/** Save `designs/pages/<page>.json` from a pinned approved design review commit. */
export async function saveApprovedDesignFromReview(
	root: string,
	page: string,
	decision: { item: string; canvas: string; revision: string }
) {
	const tree = await openDesignCommit(root, decision.canvas, decision.revision);
	if (!tree)
		throw new ExpectedCliError(
			`The approved design commit ${decision.revision} is not available in this checkout.`
		);
	const prefix = `${designsRoot}/${decision.canvas}/`;
	const manifest = canvasManifest(await tree.read(`${prefix}canvas.json`));
	const entries = new Map((await tree.list()).map((e) => [e.path, e.hash]));
	const artboards = manifest.artboards.map((board) => {
		const path = `${prefix}${board.file}`;
		const blob = entries.get(path);
		if (!blob)
			throw new ExpectedCliError(`Missing approved artboard ${path} at ${decision.revision}.`);
		return { path, blob };
	});
	if (!artboards.length) throw new ExpectedCliError('Approved design canvas has no artboards.');
	return savePageDesign(
		root,
		page,
		{
			item: decision.item,
			canvas: decision.canvas,
			revision: decision.revision,
			reviewedRevision: decision.revision,
			buildRevision: decision.revision,
			inputPath: '',
			decision: 'approved',
			artboards
		},
		'page'
	);
}
