// @harness-uid u_kw7hf3onif
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { rowsOnParts } from './buildChangeRows';
import { layoutPlanPart, withLayoutParts } from './buildLayoutPlan';
import type { PublishedPlan } from './buildTask.types';
import { readDesignViewport } from './designViewport';

const users = z.array(
	z.object({ unit: z.string(), source: z.string().optional(), tests: z.array(z.string()) })
);
const sizeVariant = z.object({
	size: z.string(),
	width: z.number(),
	height: z.number(),
	elementId: z.string(),
	usedBy: z.array(z.string())
});
const styleVariant = z.object({
	style: z.string(),
	label: z.string().optional(),
	elementId: z.string(),
	usedBy: z.array(z.string())
});
const part = z.object({
	name: z.string().min(1),
	description: z.string(),
	usedBy: z.array(z.string()),
	image: z.string().nullable().optional(),
	decision: z.string().optional(),
	designMatch: z
		.string()
		.nullish()
		.transform((v) => v ?? undefined),
	plannedBy: z.string().optional(),
	repoPath: z.string().optional(),
	status: z.string().optional(),
	sizeVariants: z.array(sizeVariant).optional(),
	styleVariants: z.array(styleVariant).optional(),
	// A change plan's rows name the existing unit they keep, adapt or replace.
	unit: z.string().optional(),
	source: z.string().optional(),
	contract: z.string().optional(),
	reason: z.string().optional(),
	tests: z.array(z.string()).optional(),
	previousImage: z.string().nullable().optional(),
	users: users.optional(),
	compatible: z.string().optional()
});
// The decisions of a change plan, saved in one block: one row for every part.
const changeRow = z.object({
	part: z.string(),
	action: z.string(),
	unit: z.string().nullish(),
	source: z.string().nullish(),
	contract: z.string().nullish(),
	reason: z.string().nullish(),
	tests: z.array(z.string()).nullish(),
	users: users.nullish(),
	compatibility: z.object({ statement: z.string() }).nullish(),
	variantOf: z.string().nullish(),
	variant: z.string().nullish()
});
const run = z.object({
	result: z.object({
		name: z.string(),
		designRevision: z.string(),
		approvalItem: z.string(),
		main: z.array(part).min(1),
		shared: z.array(part),
		data: z.array(part),
		// The shared layout parts of the page; a plan from before them has none.
		layout: z.array(layoutPlanPart).optional(),
		change: z.object({ rows: z.array(changeRow) }).optional()
	})
});
const rect = z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() });
// The plan's design tree, as far as a layout part's content slot is derived from it.
const tree = z.array(z.object({ id: z.string(), parent: z.string(), rect }));
const design = z.object({
	decision: z.string(),
	revision: z.string().optional(),
	artboards: z.array(z.object({ path: z.string() }))
});

/** The newest committed plan run for the current approved page design, or undefined when none exists. */
export async function publishedBuildPlan(
	root: string,
	name: string,
	options: { includeStale?: boolean } = {}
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
	const artboards = approved.artboards.map((board) => board.path);
	for (const { folder, time } of dated.sort((a, b) => b.time - a.time)) {
		const parsed = time ? await readJson(join(root, folder, 'run.json'), run) : undefined;
		if (!matchesDesign(parsed?.result, name, approved.revision, options.includeStale)) continue;
		return toPublishedPlan(root, parsed!.result, folder, artboards);
	}
	return undefined;
}

function matchesDesign(
	result: z.infer<typeof run>['result'] | undefined,
	name: string,
	revision?: string,
	includeStale?: boolean
) {
	if (result?.name !== name) return false;
	if (includeStale || !revision) return true;
	return result.designRevision === revision;
}

async function toPublishedPlan(
	root: string,
	result: z.infer<typeof run>['result'],
	folder: string,
	artboards: string[]
): Promise<PublishedPlan> {
	// A change plan's decisions go onto its parts here, so every reader of the plan sees them.
	const read = { ...result, folder, artboards };
	if (!read.layout?.length) return rowsOnParts(read);
	// A layout part's slot is the plan's own, or derived here from the tree the plan measured.
	const elements = (await readJson(join(root, folder, 'elements.json'), tree)) ?? [];
	const viewport = await readDesignViewport(root, { name: result.name, folder });
	return rowsOnParts(withLayoutParts(read, { elements, viewport }));
}

async function readJson<T>(path: string, schema: z.ZodType<T>) {
	const text = await readFile(path, 'utf8').catch(() => undefined);
	if (text === undefined) return undefined;
	const parsed = schema.safeParse(JSON.parse(text));
	return parsed.success ? parsed.data : undefined;
}
