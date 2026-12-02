// @harness-uid u_kw7hf3onif
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { z } from 'zod';
import type { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { ExpectedCliError } from '../../../core/errors';

const part = z.object({
	name: z.string().optional(),
	pattern: z
		.enum(['section', 'table', 'row', 'chip', 'button', 'toggle', 'meter', 'input', 'heading'])
		.optional(),
	uses: z.array(z.string().min(1)).default([]),
	change: z.string().optional(),
	image: z.string().regex(/^[a-z0-9-]+\.png$/),
	caller: z.object({ title: z.string(), path: z.string() }).optional()
});
const details = z.object({
	folder: z.string().regex(/^specification\/evidence\/[a-z0-9-]+\/[a-z0-9-]+$/),
	sourceRevision: z.string(),
	designRevision: z.string(),
	parts: z.record(z.string(), part)
});

/** Read the reviewed changes and the pictures shipped with this committed request. */
export async function buildPlanDetails(
	base: CommitTreeAdapter,
	source: CommitTreeAdapter,
	input?: string,
	root = process.cwd()
) {
	if (!input) return undefined;
	const path = input.replace(/\.md$/, '.plan.json');
	const files = new Set((await base.list()).map((file) => file.path));
	if (!files.has(path)) return undefined;
	const result = details.parse(JSON.parse(await base.read(path)));
	if (result.sourceRevision !== source.revision)
		throw new ExpectedCliError('Review the plan details against the changed source revision.');
	const sources = new Set((await source.list()).map((file) => file.path));
	for (const binding of Object.values(result.parts)) {
		if (!files.has(result.folder + '/' + binding.image))
			throw new ExpectedCliError('Missing plan picture: ' + binding.image);
		if (binding.caller && !sources.has(binding.caller.path))
			throw new ExpectedCliError('Missing caller source: ' + binding.caller.path);
	}
	return { ...result, imageBase: await imageLocation(root, base.revision, result.folder) };
}

async function imageLocation(root: string, base: string, folder: string) {
	const git = new GitAdapter(root);
	const revision = await git.run(['log', '-1', '--format=%H', base, '--', folder]);
	const remote = await git.attempt(['remote', 'get-url', 'origin']);
	const repo = remote?.match(
		/^(?:https:\/\/github\.com\/|git@github\.com:)([\w.-]+\/[\w.-]+?)(?:\.git)?$/
	)?.[1];
	const imageBase = repo
		? 'https://github.com/' + repo + '/blob/' + revision + '/' + folder
		: folder;
	return imageBase;
}
