import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { z } from 'zod';
import { findFactoryModule } from '@dafuga01/factory-runtime/modules/factoryModules';
import { toPascalCase } from '../../../../core/case';
import { ExpectedCliError } from '../../../../core/errors';
import { checkGit } from '../../../../../scripts/shared-checks/checkGit';
import {
	pagePlanPath,
	referencePath
} from '../../../../../scripts/shared-checks/TestFactory/pictureSets';
import { choosePictures } from './pagePictures';
import { designPath } from '../../../../../packages/hub/src/lib/explorer/readPartContractAndMedia';
import { imports, pinned } from '../../build-command/UIBuildFactory/existingUiFiles';
import { doubleParts, neededParts, planPage, staleParts } from './pageParts';
import type { LivePart, PagePartKind, PagePlan, PrototypeList } from './pageParts.types';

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
const partSchema = z.strictObject({
	kind: z.enum(['page', 'component', 'factory', 'module']),
	name,
	action: z.enum(['reuse', 'refine', 'build']),
	file: z.string().nullable(),
	version: z.string().nullable()
});
const planSchema: z.ZodType<PagePlan> = z.strictObject({
	schemaVersion: z.literal(1),
	page: name,
	prototype: z.string(),
	parts: z.array(partSchema)
});
const pagesSchema = z.object({
	pages: z.record(
		z.string(),
		z.object({ name: z.string(), own: z.looseObject({ a: z.array(z.string()).default([]) }) })
	)
});

const json = (root: string, path: string): unknown =>
	JSON.parse(readFileSync(join(root, path), 'utf8'));
const planFile = (page: string) => pagePlanPath(name.parse(page));

function prototypeList(root: string) {
	const path = join(referencePath, 'prototype.json');
	return existsSync(join(root, path)) ? prototypeSchema.parse(json(root, path)) : undefined;
}

/** Pages the final prototype knows are planned from it, without a model call. */
export function isPrototypePage(root: string, page: string) {
	const known = prototypeList(root)?.components.some(({ usedBy }) => usedBy.includes(page));
	return known === true;
}

/** One hash for a part: its own files and the stylesheets a component brings with it. */
function versionOf(root: string, files: readonly string[]) {
	const all = files.flatMap((file) =>
		file.endsWith('.svelte')
			? [...imports(root, [file])].filter((path) => path === file || path.endsWith('.css'))
			: [file]
	);
	const hash = createHash('sha256');
	for (const file of [...new Set(all)].sort()) hash.update(file + '\0' + pinned(root, file) + '\0');
	return hash.digest('hex');
}

function sourcesOf(tracked: readonly string[], kind: PagePartKind, part: string) {
	if (kind === 'module') {
		const file = findFactoryModule(part)?.file;
		return file ? [file] : [];
	}
	const source =
		kind === 'factory'
			? new RegExp(`^packages/(?:hub|reports)/src/lib/[\\w/-]*/${part}\\.ts$`)
			: new RegExp(`^packages/(?:hub|reports)/src/(?:[\\w-]+/)*${part}\\.svelte$`);
	return tracked.filter((path) => source.test(path));
}

function readPage(
	root: string,
	page: string,
	binding?: {
		entry: string;
		dependencies: string[];
		components: string[];
		compositions: Record<string, string>;
	}
) {
	const design = prototypeList(root);
	if (!design) throw new ExpectedCliError('The final prototype list is missing: prototype.json.');
	const { pages } = pagesSchema.parse(json(root, designPath));
	const [route, entry] =
		Object.entries(pages).find(([, row]) => toPascalCase(row.name) + 'Page' === page) ?? [];
	// An engine collection reads its declared query directly. Prototype factory guesses apply only to legacy pages.
	const factories = binding ? [] : (entry?.own.a ?? []);
	const tracked = checkGit(root, ['ls-files', '-z']).split('\0');
	// A host can register specialized components with a separate contract. Include only
	// directly imported implementations and pin them just like the shared catalog.
	if (binding) {
		const direct = imports(root, [binding.entry]);
		for (const [component, description] of Object.entries(binding.compositions)) {
			if (!name.safeParse(component).success || !description.trim())
				throw new ExpectedCliError('Invalid component contract');
			if (![...direct].some((path) => path.endsWith('/' + component + '.svelte'))) continue;
			const paths = sourcesOf(tracked, 'component', component);
			if (paths.length !== 1 || !direct.has(paths[0]!))
				throw new ExpectedCliError('Expected one directly imported ' + component);
			if (!design.components.some((c) => c.name === component))
				design.components.push({ name: component, usedBy: [page] });
		}
	}
	const needed = neededParts(design, page, factories);
	for (const component of binding?.components ?? []) {
		if (!design.components.some((c) => c.name === component))
			throw new ExpectedCliError('Unknown component ' + component);
		if (!needed.some((p) => p.kind === 'component' && p.name === component))
			needed.push({ kind: 'component', name: component });
	}
	const live = needed.map((part): LivePart => {
		if (part.kind === 'page' && binding) {
			return {
				...part,
				files: [binding.entry],
				version: versionOf(root, [binding.entry, ...binding.dependencies])
			};
		}
		const files = sourcesOf(tracked, part.kind, part.name);
		return { ...part, files, version: files.length ? versionOf(root, files) : null };
	});
	const own = live[0].files;
	const used = [...imports(root, own)]
		.filter((file) => file.endsWith('.svelte') && !own.includes(file))
		.map((file) => basename(file, '.svelte'));
	const doubles = doubleParts(design, used, live, factories);
	return { version: design.version, live, doubles, route };
}

function refuse(page: string, reasons: readonly string[], next: string): never {
	throw new ExpectedCliError([`${page} cannot be built:`, ...reasons, next].join('\n'));
}

function savedPlan(root: string, page: string) {
	const path = join(root, planFile(page));
	return existsSync(path) ? planSchema.parse(json(root, planFile(page))) : undefined;
}

/** A registered workspace override has a different entry from the shared fallback page. */
export function engineParts(
	root: string,
	page: string,
	entry: string,
	dependencies: string[],
	components: string[],
	compositions: Record<string, string> = {}
) {
	const { version, live, doubles } = readPage(root, page, {
		entry,
		dependencies,
		components,
		compositions
	});
	if (doubles.length) refuse(page, doubles, 'Use the current parts before building.');
	return planPage(page, version, live).plan;
}

/** The page and its components, as its plan names them. */
export function plannedParts(root: string, page: string) {
	const parts = savedPlan(root, page)?.parts ?? [];
	return parts.filter(({ kind }) => kind === 'page' || kind === 'component').map((p) => p.name);
}

/** `harness plan page <Page>`: pin the exact version of every part the page uses. */
export function savePagePlan(root: string, page: string) {
	const { version, live, doubles, route } = readPage(root, page);
	if (doubles.length) refuse(page, doubles, 'Use the part that is there, then plan again.');
	const { plan, plannedAgain } = planPage(page, version, live, savedPlan(root, page));
	const path = join(root, planFile(page));
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, JSON.stringify(plan, null, '\t') + '\n');
	const pictures = choosePictures(root, page, route, plan.parts);
	return { plan: planFile(page), prototype: version, pictures, plannedAgain, parts: plan.parts };
}

/** Before `harness build page <Page>`: the plan must still be exactly what the code has. */
export function checkPagePlan(root: string, page: string) {
	const plan = savedPlan(root, page);
	const again = `Run harness plan page ${page}: it plans only these parts again.`;
	if (!plan) refuse(page, ['It has no plan yet.'], again);
	const { version, live, doubles } = readPage(root, page);
	if (doubles.length) refuse(page, doubles, 'Use the part that is there, then plan again.');
	const stale = staleParts(plan, version, live);
	if (stale.length) refuse(page, stale, again);
	const missing = plan.parts.filter(({ action }) => action === 'build');
	if (missing.length)
		refuse(
			page,
			missing.map((part) => `The ${part.kind} ${part.name} is not built yet.`),
			'Build the missing parts first, then plan again.'
		);
	return plan;
}
