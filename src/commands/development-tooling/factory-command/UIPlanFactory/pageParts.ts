// @harness-uid u_mxay2kte4f
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { ExpectedCliError } from '../../../../core/errors';
import { workspaceParts } from '../../build-command/UIBuildFactory/existingUiFiles';
import type {
	LivePart,
	PagePartKind,
	PagePlan,
	PlannedPart,
	PrototypeList
} from './pageParts.types';

export const referencePath = 'output/build-plans/prototypes/harness-hub';

const keyOf = (part: { kind: PagePartKind; name: string }) => part.kind + ' ' + part.name;

/** The parts a page needs, by the names of the final prototype. */
export function neededParts(design: PrototypeList, page: string, factoryNames: readonly string[]) {
	const needed: { kind: PagePartKind; name: string }[] = [{ kind: 'page', name: page }];
	for (const { name, usedBy } of design.components)
		if (usedBy.includes(page)) needed.push({ kind: 'component', name });
	const modules = new Set<string>();
	for (const { name, line } of design.factories) {
		if (!factoryNames.includes(name)) continue;
		needed.push({ kind: 'factory', name });
		for (const step of line) if (!step.own && step.module) modules.add(step.module);
	}
	return [...needed, ...[...modules].map((name) => ({ kind: 'module' as const, name }))];
}

/** Everything that does a job twice: two files, an old name, or a step a shared module has. */
export function doubleParts(
	design: PrototypeList,
	used: readonly string[],
	live: readonly LivePart[],
	factoryNames: readonly string[]
) {
	const renamed = new Map(design.renamed.map(([old, now]) => [old, now]));
	const current = new Set(design.components.map(({ name }) => name));
	const modules = new Set(design.modules.map(({ name }) => name));
	return [
		...[...new Set(used)]
			.filter((name) => renamed.has(name) && !current.has(name))
			.map((name) => `${name} is an old name: ${renamed.get(name)} does that job.`),
		...live
			.filter(({ files }) => files.length > 1)
			.map(({ name, files }) => `${name} exists ${files.length} times: ${files.join(', ')}.`),
		...design.factories
			.filter(({ name }) => factoryNames.includes(name))
			.flatMap(({ name, line }) =>
				line
					.filter((step) => step.own && step.name && modules.has(step.name))
					.map((step) => `${name} has its own ${step.name}: the shared module does that job.`)
			)
	];
}

const actionFor = (part: LivePart): PlannedPart['action'] => {
	if (part.version === null) return 'build';
	return part.kind === 'page' ? 'refine' : 'reuse';
};

/** Plan a page, or plan again only what changed since the earlier plan. */
export function planPage(
	page: string,
	prototype: string,
	live: readonly LivePart[],
	earlier?: PagePlan
) {
	const before = new Map((earlier?.parts ?? []).map((part) => [keyOf(part), part]));
	const parts = live.map((part): PlannedPart => {
		const { kind, name, version, files } = part;
		const kept = before.get(keyOf(part));
		if (kept?.version === version) return kept;
		return { kind, name, action: actionFor(part), file: files[0] ?? null, version };
	});
	const plannedAgain = parts.filter((part) => before.get(keyOf(part)) !== part).map(keyOf);
	return { plan: { schemaVersion: 1, page, prototype, parts } satisfies PagePlan, plannedAgain };
}

/** Why one planned part may not be built from. Undefined when it is exactly what the code has. */
function staleReason(part: PlannedPart, current?: LivePart) {
	const what = 'The ' + keyOf(part);
	if (!current) return `${what} is no longer part of this page.`;
	if (current.version === part.version) return undefined;
	if (current.version === null) return `${what} is gone.`;
	if (part.version === null) return `${what} exists already: ${current.files[0]}.`;
	return `${what} changed since the plan.`;
}

/** Why this plan may not be built as it is. Empty when it matches the code exactly. */
export function staleParts(plan: PagePlan, prototype: string, live: readonly LivePart[]) {
	const now = new Map(live.map((part) => [keyOf(part), part]));
	const planned = new Set(plan.parts.map(keyOf));
	return [
		plan.prototype === prototype
			? undefined
			: `The prototype is now ${prototype}, the plan was made from ${plan.prototype}.`,
		...plan.parts.map((part) => staleReason(part, now.get(keyOf(part)))),
		...live
			.filter((part) => !planned.has(keyOf(part)))
			.map((part) => `The ${keyOf(part)} is not in the plan.`)
	].filter((reason) => reason !== undefined);
}

const name = z.string().regex(/^[\w-]+$/);
const prototypeSchema: z.ZodType<PrototypeList> = z.object({
	version: z.string(),
	components: z.array(
		z.object({ name, usedBy: z.array(z.string()), onEveryPage: z.boolean().optional() })
	),
	factories: z.array(
		z.object({
			name,
			line: z.array(z.object({ own: z.boolean(), name: name.optional(), module: name.optional() }))
		})
	),
	modules: z.array(z.object({ name })),
	renamed: z.array(z.tuple([z.string(), z.string(), z.string()]))
});

export function prototypeList(root: string) {
	const path = join(referencePath, 'prototype.json');
	return existsSync(join(root, path))
		? prototypeSchema.parse(JSON.parse(readFileSync(join(root, path), 'utf8')))
		: undefined;
}

// Integrated pages already have a concrete entry. Resolve its imports rather
// than substituting globally named prototypes for the host's components.
export function engineParts(
	root: string,
	page: string,
	entry: string,
	dependencies: string[],
	components: string[],
	roots?: string[]
) {
	const design = prototypeList(root);
	if (!design) throw new ExpectedCliError('The final prototype list is missing: prototype.json.');
	const live = workspaceParts(root, page, entry, dependencies, roots);
	for (const required of components) {
		if (!live.some((part) => part.kind === 'component' && part.name === required))
			throw new ExpectedCliError('Missing component ' + required + ' for ' + page);
	}
	return planPage(page, design.version, live).plan;
}
