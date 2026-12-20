// @harness-uid u_kw7hf3onif
import { z } from 'zod';

export const sharedLabel = 'plan-shared output: shared components';
const text = z.string().trim().min(1);
const library = z.array(z.object({ name: text, path: z.string().optional() })).min(1);
const sections = z.array(z.object({ id: text })).min(1);
const evidence = z.union([text, z.strictObject({ text })]);

function componentSchema(names: string[], ids: string[]) {
	const name = z.enum(names);
	return z.strictObject({
		name,
		componentName: text,
		content: text,
		sharedLibraryPath: text.nullable(),
		path: text.nullable(),
		usedInSections: z.array(z.enum(ids)).min(1),
		sharedDependencies: z.array(name),
		test: text.nullable(),
		rows: z.array(evidence).nullable(),
		hash: text.nullable()
	});
}

function bound(
	rows: z.infer<ReturnType<typeof componentSchema>>[],
	index: Map<string, string | undefined>
) {
	const selected = new Set(rows.map((r) => r.name));
	if (selected.size !== rows.length) return false;
	return rows.every((row) => {
		const reference = index.get(row.name) ?? null;
		const path = reference?.endsWith('.svelte') ? reference : null;
		const component = path ? path.split('/').pop()?.slice(0, -7) : row.name;
		const deps = row.sharedDependencies;
		return (
			row.sharedLibraryPath === reference &&
			row.path === path &&
			row.componentName === component &&
			new Set(deps).size === deps.length &&
			deps.every((dep) => dep !== row.name && selected.has(dep))
		);
	});
}

/** Build the wire schema from the active plan instead of using component names from a replay. */
export function sharedFields(facts?: Record<string, unknown>) {
	const entries = library.parse(facts?.['shared library index']);
	const ids = sections.parse(facts?.['plan-sections output']).map((s) => s.id);
	const index = new Map(entries.map(({ name, path }) => [name, path === '' ? undefined : path]));
	const row = componentSchema([...index.keys()], ids);
	const list = z
		.array(row)
		.min(1)
		.refine(
			(rows) => bound(rows, index),
			'Use unique indexed components with matching paths and dependencies from this selection.'
		);
	const schema = z.strictObject({ [sharedLabel]: list });
	const hint = [
		'Return only "' + sharedLabel + '" with at least one real component from the supplied index.',
		'Use its exact name and sharedLibraryPath from the index. Copy that path to path only for .svelte files, otherwise use null.',
		'Use the Svelte filename stem as componentName, or the indexed name without a Svelte path.',
		'Describe content and list actual section IDs in usedInSections. Include dependencies from this selection only, or [].',
		'Use null for absent test, rows and hash. Never invent evidence.'
	].join(' ');
	return { schema, hint: '\n' + hint, restore: (data: unknown) => data };
}
