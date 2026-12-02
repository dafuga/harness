import { z } from 'zod';

const label = z.string().trim().min(1);
export const rectangle = z.object({
	x: z.number(),
	y: z.number(),
	width: z.number().positive(),
	height: z.number().positive()
});
const concept = z.object({ name: label, description: label });
const part = concept.extend({
	scope: z.enum(['main', 'shared']),
	uses: z.array(label),
	action: z.enum(['build', 'adapt', 'reuse']).optional(),
	library: label.optional(),
	rect: rectangle.optional()
});
export const design = z.object({
	page: label,
	root: label,
	board: z.object({ path: label, blob: label }),
	parts: z.array(part),
	needs: z.array(concept)
});
const match = z.object({ reference: label, generated: label, reason: label });
export const review = z.object({
	referenceHash: label,
	generatedHash: label,
	parts: z.array(match),
	needs: z.array(match)
});
export type Design = z.infer<typeof design>;
export type Match = z.infer<typeof match>;
export type Review = Pick<z.infer<typeof review>, 'parts' | 'needs'>;
export function key(name: string) {
	return name.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
}
export function validateDesign(raw: unknown) {
	const page = design.parse(raw);
	for (const rows of [page.parts, page.needs]) {
		const names = new Set(rows.map((r) => key(r.name)));
		if (names.size !== rows.length) throw new Error('Duplicate design concept name');
	}
	if (!page.parts.some((r) => r.scope === 'main' && r.name === page.root))
		throw new Error('Unknown design root');
	const names = new Set(page.parts.map((r) => key(r.name)));
	for (const row of page.parts)
		for (const used of row.uses)
			if (!names.has(key(used))) throw new Error('Unknown design part in uses: ' + used);
	return page;
}

const generatedPart = concept.extend({
	usedBy: z.array(label),
	image: label,
	designMatch: label.nullable().optional()
});
const measured = z.object({
	stage: z.enum(['data', 'main', 'shared']),
	attempt: z.number().int().positive(),
	model: label,
	effort: label,
	costUsd: z.number().nonnegative(),
	minutes: z.number().nonnegative()
});
const designReceipt = z.object({
	result: z.object({
		basis: z.literal('approved design'),
		name: label,
		main: z.array(generatedPart),
		shared: z.array(generatedPart),
		data: z.array(concept.extend({ usedBy: z.array(label) })),
		pictures: z.array(rectangle.extend({ file: label })),
		generation: z.object({ artboard: label, artboardBlob: label, steps: z.array(measured) })
	}),
	inputs: z.object({ library: z.array(z.object({ name: label })) })
});
export function readDesignRun(value: unknown) {
	const { result, inputs } = designReceipt.parse(value);
	const all = [...result.main, ...result.shared];
	const pictures = new Map(result.pictures.map((p) => [p.file, p]));
	if (pictures.size !== result.pictures.length)
		throw new Error('Duplicate design picture filename');
	const shared = new Set(result.shared.map((p) => p.name));
	const names = new Set(all.map((p) => p.name));
	for (const p of all)
		for (const caller of p.usedBy)
			if (!names.has(caller)) throw new Error('Unknown caller in design receipt: ' + caller);
	const parts = all.map((p) => ({
		name: p.name,
		description: p.description,
		scope: shared.has(p.name) ? 'shared' : 'main',
		action: shared.has(p.name) ? (p.designMatch ? 'reuse' : 'build') : undefined,
		library: p.designMatch ?? undefined,
		uses: all.filter((child) => child.usedBy.includes(p.name)).map((child) => child.name),
		rect: pictures.get(p.image)
	}));
	const { artboard: path, artboardBlob: blob, steps } = result.generation;
	return {
		page: validateDesign({
			page: result.name,
			root: result.name,
			board: { path, blob },
			parts,
			needs: result.data
		}),
		steps,
		library: inputs.library.map((p) => p.name)
	};
}
