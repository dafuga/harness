// @harness-uid u_kw7hf3onif
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { withDesignLooks } from './buildPartLooks';
import { buildPartRows } from './buildPartRows';
import { withThemeColours } from './buildThemeTokens';
import { readDesignLooks } from './designLook';
import { partTesterFolder } from './part-tester/partTesterHash';
import type { ColourToken } from './part-tester/partStyle.types';
import type { PostedPlan } from './planReviewPost.types';
import type { PlanColourRole, PlanColourRoles } from './planReviewTable.types';

const box = z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() });
const checkSchema = z.object({
	visual: z.array(
		z.object({ name: z.string(), image: z.string().nullish(), elementIds: z.array(z.string()) })
	)
});
const elementsSchema = z.array(
	z.object({
		id: z.string(),
		parent: z.string(),
		tag: z.string(),
		role: z.string(),
		label: z.string(),
		text: z.string(),
		rect: box,
		placeholder: z.string().optional()
	})
);
const rowsSchema = z.object({
	parts: z.array(
		z.object({
			part: z.string(),
			colours: z
				.array(
					z.object({
						use: z.string(),
						colour: z.string(),
						token: z.string().optional(),
						design: z.string().optional(),
						nearest: z.object({ token: z.string(), colour: z.string() }).optional()
					})
				)
				.optional()
		})
	)
});

/** Pure: distinct colours without an app theme token, with every part that draws each one. */
export function newColourRoles(
	parts: {
		part: string;
		colours?: (Pick<ColourToken, 'colour' | 'token' | 'design' | 'nearest'> & { use: string })[];
	}[]
): PlanColourRole[] {
	const found = new Map<string, PlanColourRole>();
	for (const { part, colours } of parts) {
		for (const entry of colours ?? []) {
			if (entry.token) continue;
			const key = `${entry.use} ${entry.colour}`;
			const kept = found.get(key);
			if (kept) {
				if (!kept.parts.includes(part)) kept.parts.push(part);
				continue;
			}
			found.set(key, {
				use: entry.use,
				colour: entry.colour,
				...(entry.design ? { design: entry.design } : {}),
				...(entry.nearest ? { nearest: entry.nearest } : {}),
				parts: [part]
			});
		}
	}
	return [...found.values()];
}

async function readJson<T>(path: string, schema: z.ZodType<T>): Promise<T | undefined> {
	const text = await readFile(path, 'utf8').catch(() => undefined);
	if (text === undefined) return undefined;
	const parsed = schema.safeParse(JSON.parse(text));
	return parsed.success ? parsed.data : undefined;
}

const asParts = (parts: PostedPlan['main']) =>
	parts.map((part) => ({ ...part, description: part.name }));

/**
 * Read the new colour roles of a plan from its saved `part-rows.json`, or from the design and
 * app theme when `check.json` and `elements.json` are present. Failures stay a message so a
 * plan review is never dropped because the browser could not open.
 */
export async function planNewColourRoles(
	root: string,
	plan: PostedPlan,
	target?: string
): Promise<PlanColourRoles> {
	const saved = await readJson(join(root, plan.folder, 'part-rows.json'), rowsSchema).catch(
		() => undefined
	);
	if (saved) return { roles: newColourRoles(saved.parts) };
	if (!existsSync(join(root, partTesterFolder))) return { roles: [] };
	const crops = await readJson(join(root, plan.folder, 'check.json'), checkSchema);
	const tree = await readJson(join(root, plan.folder, 'elements.json'), elementsSchema);
	if (!crops || !tree) return { roles: [] };
	try {
		const read = {
			main: asParts(plan.main),
			shared: asParts([...(plan.layout ?? []), ...plan.shared]),
			data: [],
			visual: crops.visual,
			elements: tree
		};
		const design = await readDesignLooks(root, plan.name, tree, plan.folder);
		if ('reason' in design) return { error: design.reason };
		const looked = withDesignLooks(buildPartRows(read), read, design);
		const named = await withThemeColours(looked, root, target, design.tokens);
		return { roles: newColourRoles(named.parts) };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { error: message.split('\n')[0].trim() };
	}
}
