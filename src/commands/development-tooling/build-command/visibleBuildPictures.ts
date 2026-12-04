// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { ExpectedCliError } from '../../../core/errors';

const id = z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/);
const manifest = z.object({
	artboard: z.string(),
	artboardBlob: id,
	revision: id,
	crops: z.record(
		z.string(),
		z.object({
			selector: z.string().min(1),
			blob: id,
			rect: z.object({
				x: z.number().nonnegative(),
				y: z.number().nonnegative(),
				width: z.number().positive(),
				height: z.number().positive()
			})
		})
	)
});

/** Accept only crops recorded for the request's target artboard and present at the review revision. */
export async function visibleBuildPictures(
	base: CommitTreeAdapter,
	input: string,
	review: { folder: string; designRevision: string; artboard?: string },
	root: string
) {
	if (!review.artboard) return new Set<string>();
	assertTarget(await base.read(input), review.artboard, review.designRevision);
	const pins = manifest.parse(JSON.parse(await base.read(review.folder + '/crops.json')));
	const tree = await CommitTreeAdapter.open(root, review.designRevision);
	const approved = (await tree.list()).find((file) => file.path === review.artboard);
	const files = new Map((await base.list()).map((file) => [file.path, file.hash]));
	if (
		pins.revision !== tree.revision ||
		pins.artboard !== review.artboard ||
		pins.artboardBlob !== approved?.hash ||
		files.get(review.artboard) !== pins.artboardBlob
	)
		throw new ExpectedCliError('The review pictures do not match the committed target artboard.');
	for (const [name, crop] of Object.entries(pins.crops)) {
		if (!/^[a-z0-9-]+\.png$/.test(name) || files.get(review.folder + '/' + name) !== crop.blob)
			throw new ExpectedCliError('Missing or changed target-page crop: ' + name);
	}
	return new Set(Object.keys(pins.crops));
}

function assertTarget(input: string, artboard: string, revision: string) {
	const header = (input.split(/^---\s*$/m)[1] ?? '').split(/\r?\n/);
	if (
		!header.includes('reviewArtboard: ' + artboard) ||
		!header.includes('designRevision: ' + revision) ||
		!header.includes('designCanvas: ' + artboard.split('/')[1])
	)
		throw new ExpectedCliError('The picture source does not match the target artboard.');
}
