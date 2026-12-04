// @harness-uid u_kw7hf3onif
import { visibleBuildPictures } from './visibleBuildPictures';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { z } from 'zod';
import type { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { ExpectedCliError } from '../../../core/errors';

const part = z.object({
	name: z.string().optional(),
	fromPlan: z
		.string()
		.regex(/^specification\/features\/(?:planned|implemented)\/[a-z0-9-]+\.plan\.json$/)
		.optional(),
	pattern: z
		.enum([
			'section',
			'table',
			'row',
			'chip',
			'button',
			'toggle',
			'meter',
			'input',
			'heading',
			'control',
			'card',
			'tag'
		])
		.optional(),
	uses: z.array(z.string().min(1)).default([]),
	change: z.string().optional(),
	image: z.string().regex(/^[a-z0-9-]+\.png$/),
	caller: z.object({ title: z.string(), path: z.string() }).optional()
});
const details = z.object({
	folder: z.string().regex(/^specification\/evidence\/[a-z0-9-]+\/[a-z0-9-]+$/),
	artboard: z
		.string()
		.regex(/^designs\/[a-z0-9-]+\/[A-Za-z0-9_-]+\.html$/)
		.optional(),
	openedFrom: z.string().optional(),
	sourceRevision: z.string(),
	designRevision: z.string(),
	data: z
		.record(
			z.string(),
			z.object({
				name: z.string().min(1),
				description: z.string().min(1),
				usedBy: z.array(z.string().min(1)).optional()
			})
		)
		.default({}),
	parts: z.record(z.string(), part)
});

/** Read the reviewed changes and the pictures shipped with this committed request. */
export async function buildPlanDetails(
	base: CommitTreeAdapter,
	source: CommitTreeAdapter,
	input?: string,
	root: string = process.cwd()
) {
	if (!input) return undefined;
	const path = input.replace(/\.md$/, '.plan.json');
	const files = new Set((await base.list()).map((file) => file.path));
	if (!files.has(path)) return undefined;
	const result = details.parse(JSON.parse(await base.read(path)));
	if (result.sourceRevision !== source.revision)
		throw new ExpectedCliError('Review the plan details against the changed source revision.');
	const sources = new Set((await source.list()).map((file) => file.path));
	for (const [id, binding] of Object.entries(result.parts)) {
		await validateSharedOrigin(base, source.revision, id, binding);
		if (!files.has(result.folder + '/' + binding.image))
			throw new ExpectedCliError('Missing plan picture: ' + binding.image);
		if (binding.caller && !sources.has(binding.caller.path))
			throw new ExpectedCliError('Missing caller source: ' + binding.caller.path);
	}
	const visiblePictures = await visibleBuildPictures(base, input, result, root);
	return {
		...result,
		visiblePictures,
		imageBase: await imageLocation(root, base.revision, result.folder)
	};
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

async function validateSharedOrigin(
	base: CommitTreeAdapter,
	sourceRevision: string,
	id: string,
	binding: z.infer<typeof part>
) {
	if (binding.fromPlan) {
		const other = details.parse(JSON.parse(await base.read(binding.fromPlan)));
		const shared = other.parts[id];
		if (
			other.sourceRevision !== sourceRevision ||
			!shared?.change ||
			!shared.pattern ||
			shared.pattern === 'section' ||
			shared.pattern !== binding.pattern ||
			binding.change
		)
			throw new ExpectedCliError('Invalid shared component reference: ' + id);
	}
}

export function validatePictures(
	details: Awaited<ReturnType<typeof buildPlanDetails>>,
	declared: string[]
) {
	if (details?.artboard) {
		for (const id of declared) {
			if (details.data[id]) continue;
			const binding = details.parts[id];
			if (!binding || !details.visiblePictures.has(binding.image))
				throw new ExpectedCliError('Missing target-page crop for proposed change: ' + id);
		}
	}
}
