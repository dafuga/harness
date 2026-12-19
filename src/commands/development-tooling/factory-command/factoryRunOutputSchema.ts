// @harness-uid u_kw7hf3onif
import { z } from 'zod';

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mergeArrayObjects(
	rows: Record<string, unknown>[],
	path: string,
	depth: number,
	nonEmptyLists: Set<string>
): z.ZodType {
	const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))];
	const fields = keys.map((key) => {
		const present = rows.filter((row) => key in row);
		const schema = inferOutputSchema(present[0][key], path + '.' + key, nonEmptyLists, depth);
		return [key, present.length === rows.length ? schema : schema.optional()];
	});
	return z.looseObject(Object.fromEntries(fields));
}

function inferPrimitiveSchema(sample: unknown): z.ZodType {
	if (typeof sample === 'string') return z.string();
	if (typeof sample === 'boolean') return z.boolean();
	if (typeof sample === 'number') return z.number();
	return z.unknown();
}

/** Infer a Zod schema from a sample output, marking fields absent on some array elements optional. */
export function inferOutputSchema(
	sample: unknown,
	path: string,
	nonEmptyLists: Set<string>,
	depth = 0
): z.ZodType {
	if (depth >= 6) return z.unknown();
	if (Array.isArray(sample)) {
		const elem =
			sample.length > 1 && sample.every(isRecord)
				? mergeArrayObjects(sample, path, depth + 1, nonEmptyLists)
				: inferOutputSchema(sample[0], path, nonEmptyLists, depth + 1);
		const items = z.array(elem);
		return nonEmptyLists.has(path) ? items.min(1) : items;
	}
	if (isRecord(sample)) {
		const fields = Object.entries(sample).map(([key, value]) => [
			key,
			inferOutputSchema(value, path + '.' + key, nonEmptyLists, depth + 1)
		]);
		return z.looseObject(Object.fromEntries(fields));
	}
	return inferPrimitiveSchema(sample);
}

export const uiFileBundle = z.strictObject({
	files: z
		.array(z.strictObject({ path: z.string(), content: z.string().max(1048576) }))
		.min(1)
		.max(100)
});
// Ask for structured files at the provider boundary. The generated step consumes JSON text.
const uiCode = z.strictObject({ 'ui-part-code': uiFileBundle });
const uiPrompt =
	'Return ui-part-code as an object with a files array covering every judge row in wave dependency order. For each prepared target use its exact path and the complete Svelte source as content. For each prepared part put exactly one literal data-part="PART" on a regular HTML element in its assigned file, replacing PART with the exact part name. Include each file once. Implement accessible landmarks and labels. No Markdown or bare module text.';

export const uiCodeFields = {
	schema: uiCode,
	prompt: uiPrompt,
	hint: '',
	restore: (data: unknown) => ({
		'ui-part-code': JSON.stringify(uiCode.parse(data)['ui-part-code'])
	})
};
