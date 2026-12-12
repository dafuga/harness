import { z } from 'zod';
import { codePartInput, codeFactText, preparedRow } from './factoryRunCodeFacts';
import type { FactoryPaidModelContext } from './factoryRunModel.types';
import { modelError } from './factoryRunOutput';

function invalid(): never {
	throw modelError('E_UI_CODE_FACTS', 'Missing or inconsistent verified UI file assignments.');
}

const assignment = preparedRow
	.extend({ part: z.string().regex(/\S/) })
	.refine(
		(row) => row.target === row.path && row.path.endsWith('/' + row.componentName + '.svelte')
	);
const assignments = z.array(assignment).min(1).max(100);

function pinnedRows(facts: Record<string, unknown>) {
	const prepared = assignments.safeParse(facts['prepared-targets']);
	const judged = assignments.safeParse(facts['judge-rows']);
	const design = z.object({ planSha256: z.string() }).safeParse(facts['approved design']);
	if (!prepared.success || !judged.success || !design.success) invalid();
	return { prepared: prepared.data, judged: judged.data, sha: design.data.planSha256 };
}
function mandatoryParts(facts: Record<string, unknown>) {
	const { prepared, judged, sha } = pinnedRows(facts);
	const pending = new Map<string, string>();
	const groups = new Map<string, string[]>();
	for (const { part, path, planSha256 } of prepared) {
		if (planSha256 !== sha || pending.has(part)) invalid();
		pending.set(part, path);
		const names = groups.get(path) ?? [];
		names.push(part);
		groups.set(path, names);
	}
	for (const { part, path, planSha256 } of judged) {
		if (pending.get(part) !== path || planSha256 !== sha) invalid();
		pending.delete(part);
	}
	if (pending.size) invalid();
	return Array.from(groups, ([path, parts]) => ({ path, parts }));
}

function fileFields(paths: string[]) {
	const file = z.strictObject({
		path: z.enum(paths),
		content: z
			.string()
			.min(1)
			.refine((text) => /\S/.test(text))
	});
	const schema = z.strictObject({
		files: z
			.array(file)
			.length(paths.length)
			.refine((files) => new Set(files.map((item) => item.path)).size === paths.length)
	});
	function restore(data: unknown) {
		// Injected callers may not run the subscription parser. Never repair model text.
		const parsed = schema.safeParse(data);
		if (!parsed.success)
			throw modelError('E_MODEL_OUTPUT', 'Expected exactly one source file per prepared UI path.');
		return { 'ui-part-code': JSON.stringify(parsed.data) };
	}
	return { schema, restore, hint: '' };
}

/** Only completed host evidence can authorize file paths. No caller-supplied map is read. */
export function codeFileInput(
	raw: Record<string, unknown>,
	bind: FactoryPaidModelContext['uiCodeFacts']
) {
	if (!bind) invalid();
	const { facts, images } = codePartInput(raw, bind);
	const parts = mandatoryParts(facts);
	facts['mandatory parts'] = parts;
	const fields = fileFields(parts.map((row) => row.path));
	return { facts, images, fields, json: codeFactText(facts) };
}
