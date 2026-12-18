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
