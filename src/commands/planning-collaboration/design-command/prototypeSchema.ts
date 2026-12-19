import { timelineSchema } from './prototypeTemporal';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import { ExpectedCliError } from '../../../core/errors';

const text = z
	.string()
	.trim()
	.min(1)
	.max(1200)
	.regex(/^(?!.*(?:<|https?:\/\/|javascript:))/is);
const id = z.string().regex(/^[a-zA-Z][\w-]{0,63}$/);
const view = z.enum([
	'board',
	'gallery',
	'list',
	'calendar',
	'metrics',
	'table',
	'timeline',
	'people',
	'cards'
]);
const preview = z.strictObject({ view, items: z.array(text).min(1).max(12) });
const card = z.strictObject({
	title: text,
	project: text,
	meta: text,
	detail: text,
	action: text,
	preview: preview.optional()
});
const section = z.strictObject({
	title: text,
	view: view.optional(),
	records: z.array(card).min(1).max(30)
});
export const pageSchema = z.strictObject({
	timeline: timelineSchema.optional(),
	id,
	title: text,
	subtitle: text,
	layout: z.enum(['board', 'gallery', 'list', 'grid', 'stack', 'tabs', 'split']),
	sections: z.array(section).min(1).max(12)
});
export const designSchema = z.strictObject({
	title: text,
	pages: z.array(pageSchema).min(1).max(20)
});
export type PrototypePage = z.infer<typeof pageSchema>;
export type PrototypeDesign = z.infer<typeof designSchema>;

const contract = z.strictObject({
	name: id,
	responsibility: text,
	inputs: text,
	outputs: text,
	errors: text,
	reads: text,
	writes: text,
	recommendation: text,
	sources: z.array(id).max(20)
});
const parts = z.array(contract).min(1).max(40);
export const planSchema = z.strictObject({ components: parts, app: parts, server: parts });
const facts = z.strictObject({
	name: id,
	file: z.string(),
	props: z.array(z.string()),
	choices: z.array(z.string()),
	labels: z.array(z.string()),
	children: z.array(z.string())
});
const savedPlan = planSchema.extend({ evidence: z.array(facts).optional() });
export const bundleSchema = z.strictObject({
	version: z.literal(1),
	revision: z.string(),
	parent: z.string().nullable(),
	design: designSchema,
	plans: z.record(id, savedPlan),
	model: text,
	planner: text,
	changedPageIds: z.array(id)
});
export type PrototypeBundle = z.infer<typeof bundleSchema>;

export function revision(value: unknown) {
	return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}
export function reviewDesign(design: PrototypeDesign, previous?: PrototypeDesign) {
	const pages = new Map(design.pages.map((p) => [p.id, p]));
	if (pages.size !== design.pages.length || previous?.pages.some((p) => !pages.has(p.id)))
		throw new ExpectedCliError('Duplicate or missing page ID.');
	const changed = design.pages
		.filter((page) => {
			const before = previous?.pages.find((p) => p.id === page.id);
			return !before || revision(before) !== revision(page);
		})
		.map((p) => p.id);
	if (!changed.length) throw new ExpectedCliError('No page changed.');
	return changed;
}
