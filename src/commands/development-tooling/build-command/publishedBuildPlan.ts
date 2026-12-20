// @harness-uid u_kw7hf3onif
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import type { PublishedPlan } from './buildTask.types';

const part = z.object({
	id: z.string().optional(),
	layoutRole: z.string().optional(),
	kind: z.string().optional(),
	name: z.string().min(1),
	description: z.string(),
	usedBy: z.array(z.string()),
	image: z.string().nullable().optional(),
	decision: z.string().optional(),
	source: z.string().nullable().optional(),
	status: z.string().optional()
});
const run = z.object({
	result: z.object({
		name: z.string(),
		designRevision: z.string(),
		approvalItem: z.string(),
		layout: z.array(part).optional(),
		main: z.array(part).min(1),
		shared: z.array(part),
		data: z.array(part)
	})
});
const design = z.object({
	decision: z.string(),
	artboards: z.array(z.object({ path: z.string() }))
});

/** The newest committed plan run for an approved page design, or undefined when none exists. */
export async function publishedBuildPlan(
	root: string,
	name: string
): Promise<PublishedPlan | undefined> {
	const approved = await readJson(join(root, 'designs/pages', name + '.json'), design);
	if (approved?.decision !== 'approved') return undefined;
	const base = join('output/build-plans', encodeURIComponent(name));
	const runs = (await readdir(join(root, base)).catch(() => [] as string[])).filter((entry) =>
		entry.startsWith('run-')
	);
	const git = new GitAdapter(root);
	const dated = await Promise.all(
		runs.map(async (entry) => {
			const folder = join(base, entry);
			const time = await git.attempt(['log', '-1', '--format=%ct', '--', folder]);
			return { folder, time: Number(time ?? 0) };
		})
	);
	for (const { folder, time } of dated.sort((a, b) => b.time - a.time)) {
		const parsed = time ? await readJson(join(root, folder, 'run.json'), run) : undefined;
		if (parsed?.result.name !== name) continue;
		const artboards = approved.artboards.map((board) => board.path);
		return { ...parsed.result, folder, artboards };
	}
	return undefined;
}

async function readJson<T>(path: string, schema: z.ZodType<T>) {
	const text = await readFile(path, 'utf8').catch(() => undefined);
	if (text === undefined) return undefined;
	const parsed = schema.safeParse(JSON.parse(text));
	return parsed.success ? parsed.data : undefined;
}
