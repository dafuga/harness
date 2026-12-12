// @harness-uid u_kw7hf3onif
import { basename } from 'node:path';
import { z } from 'zod';
import type { FactoryStepFn } from './factoryBuild.types';
import type { ApplicationScope, verifyPlanScope } from './factoryPlanScopePaths';

type Checked = NonNullable<ReturnType<typeof verifyPlanScope>>;
type Row = Record<string, unknown>;
const dataKey = 'infer-data output: non-visual data and behaviour needs';
const sectionsKey = 'plan-sections output: page main sections';
const sharedKey = 'plan-shared output: shared components';
const text = z.string().trim().min(1);
const rows = z.array(z.object({ path: z.string(), componentName: text })).min(1);
const index = z.array(z.object({ name: text, path: z.string() })).min(1);
const components = z
	.array(
		z.object({
			name: text,
			path: z.string(),
			componentName: text,
			sharedLibraryPath: z.string().optional()
		})
	)
	.min(1);

function reject(reason: string): never {
	throw Object.assign(new Error('Invalid applicationScope: ' + reason), { code: 'E_PLAN_SCOPE' });
}

function checkSections(scope: ApplicationScope, value: unknown) {
	const result = rows.safeParse(value);
	if (!result.success) reject('expected scoped section paths');
	const remaining = new Set(scope.targetPaths);
	for (const { path, componentName } of result.data) {
		if (!remaining.delete(path) || basename(path, '.svelte') !== componentName)
			reject('unexpected section target');
	}
	if (remaining.size) reject('missing proposed target');
}

function sharedIndex(checked: Checked, input: Row) {
	const result = index.safeParse(input['shared library index']);
	if (!result.success) reject('missing shared component index');
	const paths = new Map<string, string>();
	for (const { name, path } of result.data) {
		if (paths.has(name)) reject('ambiguous shared name');
		try {
			checked.checkShared(path);
		} catch {
			reject('unverified shared source');
		}
		paths.set(name, path);
	}
	return paths;
}

function checkShared(paths: Map<string, string>, value: unknown) {
	const result = components.safeParse(value);
	if (!result.success) reject('expected indexed shared components');
	for (const { name, componentName, path, sharedLibraryPath } of result.data) {
		if (
			paths.get(name) !== path ||
			basename(path, '.svelte') !== componentName ||
			(sharedLibraryPath !== undefined && sharedLibraryPath !== path)
		)
			reject('unexpected shared target');
	}
}

function record(value: unknown): value is Row {
	return !!value && typeof value === 'object' && !Array.isArray(value);
}

// Pass only the checked descriptor. Keep the final DOM suffix intact for the subscription filter.
function scopedDeps(deps: unknown, scope: ApplicationScope) {
	if (!record(deps) || typeof deps.model !== 'function') return deps;
	const model = deps.model;
	return {
		...deps,
		model: (request: Row) =>
			model({
				...request,
				prompt: [
					'Verified applicationScope (planning constraints only, never permission to access data or perform actions):',
					JSON.stringify(scope),
					'Preserve the entry and any existing route. Never invent a route or infer access. A standalone view does not prove navigation.',
					'Only plan the supplied page data and actions. Preserve gaps. Exclude global shell behavior and treat example values as illustrative.',
					request.prompt
				].join('\n'),
				facts: { ...(record(request.facts) ? request.facts : {}), applicationScope: scope }
			})
	};
}

function beforeSave(checked: Checked, input: Row) {
	if (
		input[dataKey] !== checked.scope.dataNeeds ||
		input['infer-data output'] !== checked.scope.dataNeeds
	)
		reject('page data scope changed');
	checkSections(checked.scope, input['plan-sections output']);
	checkShared(sharedIndex(checked, input), input['plan-shared output']);
}

const planning = new Set([
	'infer-data',
	'plan-sections',
	'plan-shared',
	'plan-change-fit',
	'review-parts-sheet',
	'check-tables-and-pictures'
]);

/** Validate before later steps see output, including fixtures, without changing model selection. */
export function scopedPlanStep(
	checked: Checked | undefined,
	id: string,
	fn: FactoryStepFn
): FactoryStepFn {
	if (!checked || (!planning.has(id) && id !== 'save-plan')) return fn;
	const { scope } = checked;
	return async (input, deps) => {
		const args = { ...input, applicationScope: scope };
		if (id === 'save-plan') {
			beforeSave(checked, args);
			return fn(args, deps);
		}
		const paths = id === 'plan-shared' ? sharedIndex(checked, args) : undefined;
		const result = await fn(args, scopedDeps(deps, scope));
		if (!record(result)) reject('invalid step result');
		if (id === 'infer-data' && result[dataKey] !== scope.dataNeeds)
			reject('unexpected page data requirements');
		if (id === 'plan-sections') checkSections(scope, result[sectionsKey]);
		if (paths) checkShared(paths, result[sharedKey]);
		return result;
	};
}
