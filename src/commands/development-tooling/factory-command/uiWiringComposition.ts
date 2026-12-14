// @harness-uid u_kw7hf3onif
// Hub page composition contract (reuse-first). Every Hub page is composed
// of catalog components; a plan or bundle that binds everything to the page
// file itself is a monolith and is rejected.
import { posix } from 'node:path';
import ts from 'typescript';
import type {
	CompositionBindingRow,
	CompositionRequirement,
	CompositionSpec
} from './uiWiringComposition.types';
import {
	BUILT_COMPONENTS_ROOT,
	canonicalComponentPath,
	compositionSpecFor,
	isCompositionTarget
} from './uiWiringCompositionSpecs';
import {
	CHAT_SHARED_BLOCK_DEPS,
	CHAT_SHARED_CARD_RULES,
	isChatSharedBuildingBlock
} from '../../../configs/agents-providers/chatSharedPartsConfig';
import { galleryIssues, gallerySpecFor } from './uiWiringGallery';

export type { CompositionBindingRow, CompositionRequirement, CompositionSpec };
export { canonicalComponentPath, compositionSpecFor, isCompositionTarget };

function suffix(path: string): string {
	const parts = canonicalComponentPath(path).split('/');
	return parts.slice(-2).join('/');
}

function present(paths: string[], requirement: CompositionRequirement): boolean {
	const candidates = [requirement.component, ...(requirement.alt ? [requirement.alt.component] : [])];
	return candidates.some((comp) => {
		const wanted = suffix(comp);
		return paths.some(
			(p) => canonicalComponentPath(p) === canonicalComponentPath(comp) || suffix(p) === wanted
		);
	});
}

function missing(spec: CompositionSpec, paths: string[]): CompositionRequirement[] {
	return spec.required.filter((r) => !present(paths, r));
}

/** Fail-closed composition check for planned bindings (empty = composed). */
export function compositionIssues(
	target: string,
	rows: readonly CompositionBindingRow[]
): string[] {
	const spec = compositionSpecFor(target);
	const forbidden =
		spec &&
		rows.some((r) =>
			/\/(?:SectionHeading|CardFrame)\.svelte$/.test(canonicalComponentPath(r.component))
		)
			? [
					`Page ${target} must not use SectionHeading or CardFrame for page headers or wrappers; compose PageHeading (${BUILT_COMPONENTS_ROOT}PageHeading.svelte) and typed cards instead`
				]
			: [];
	const baseIssues =
		spec && rows.length
			? missing(
					spec,
					rows.map((r) => r.component)
				).map(
					(r) =>
						`Hub page ${target} must compose catalog component ${r.name} (${canonicalComponentPath(r.component)}); monolith page bindings are rejected`
				)
			: [];
	return [...forbidden, ...baseIssues, ...galleryIssues(target, rows)];
}

/** Bundle check for emitted files: a page file alone is a monolith. */
export function compositionSourceIssues(target: string, paths: readonly string[]): string[] {
	const spec = compositionSpecFor(target);
	if (!spec) return [];
	return missing(spec, [...paths]).map(
		(r) =>
			`Hub page ${target} bundle is a monolith: missing catalog component file ${r.name} (${canonicalComponentPath(r.component)})`
	);
}

/** Exact POSIX relative import specifier from `fromPath` to `toPath` (always starting with ./ or ../). */
export function relativeImportSpecifier(fromPath: string, toPath: string): string {
	const rel = posix.relative(posix.dirname(fromPath), canonicalComponentPath(toPath));
	return rel.startsWith('.') ? rel : `./${rel}`;
}

/** Build prompt hook: compose catalog components, never a monolith page. */
export function compositionPromptText(
	target: string,
	pagePath = `src/pages/${target}.svelte`,
	planBindings?: ReadonlyArray<{ component?: string }>
): string {
	const spec = compositionSpecFor(target);
	if (!spec) return '';
	const approved = approvedCatalogComponents(target, planBindings);
	return [
		'Hub page composition (reuse-first; a monolith page that repeats catalog markup inline is rejected):',
		...approved.map(
			(r) =>
				`- Compose ${r.name} (${canonicalComponentPath(r.component)}) for ${r.role}; import using the exact relative path: import ${r.name} from '${relativeImportSpecifier(pagePath, r.component)}'; (NEVER use a bare "packages/..." or "src/..." specifier).`
		),
		'- The page file renders its heading and cards through those catalog components instead of repeating their markup. Reuse the catalog component; do not re-declare its region on the page component.'
	].join('\n');
}

/** Exact approved catalog components for a target across Hub, gallery, chat shared-parts, and adopted plan bindings. */
export function approvedCatalogComponents(
	target: string,
	planBindings?: ReadonlyArray<{ component?: string }>
): CompositionRequirement[] {
	if (typeof target !== 'string' || !target.trim()) return [];
	const chatBlocks =
		CHAT_SHARED_CARD_RULES[target]?.blocks ??
		(isChatSharedBuildingBlock(target) ? (CHAT_SHARED_BLOCK_DEPS[target] ?? []) : []);
	const chatRequirements: CompositionRequirement[] = chatBlocks.map((name) => ({
		name,
		component: BUILT_COMPONENTS_ROOT + `${name}.svelte`,
		role: `shared chat building block ${name}`
	}));
	const adoptedBlocks: CompositionRequirement[] = [];
	for (const b of planBindings ?? []) {
		if (typeof b?.component !== 'string') continue;
		const name = posix.basename(b.component, '.svelte');
		if (name !== target && isChatSharedBuildingBlock(name)) {
			adoptedBlocks.push({
				name,
				component: canonicalComponentPath(b.component),
				role: `adopted shared building block ${name}`
			});
		}
	}
	const base = [
		...(compositionSpecFor(target)?.required ?? []),
		...(gallerySpecFor(target)?.required ?? []),
		...chatRequirements,
		...adoptedBlocks
	];
	const items = base.flatMap((item) =>
		item.alt ? [item, { name: item.alt.name, component: item.alt.component, role: item.role }] : [item]
	);
	const seen = new Set<string>();
	return items.filter((item) => {
		const key = canonicalComponentPath(item.component);
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

function resolveImportPath(fromPath: string, specifier: string): string | undefined {
	if (specifier.startsWith('./') || specifier.startsWith('../')) {
		const resolved = posix.normalize(posix.join(posix.dirname(fromPath), specifier));
		if (resolved.startsWith('../') || resolved.startsWith('/')) return undefined;
		return canonicalComponentPath(resolved);
	}
	if (specifier.startsWith('$reports/'))
		return canonicalComponentPath('packages/reports/src/' + specifier.slice('$reports/'.length));
	return undefined;
}

/** Refuse bare repo paths ("packages/..." or "src/...") with the exact relative import specifier. */
export function bareRepoImportHint(
	fromPath: string,
	specifier: string,
	approved: readonly CompositionRequirement[]
): string | undefined {
	if (!specifier.startsWith('packages/') && !specifier.startsWith('src/')) return undefined;
	const canonical = canonicalComponentPath(specifier);
	const matched = approved.find((r) => canonicalComponentPath(r.component) === canonical);
	const expected = relativeImportSpecifier(fromPath, matched ? matched.component : canonical);
	return `bare repo-path import "${specifier}" fails in browser ESM (must start with "./", "../", or "$reports/"); use the exact relative import "${expected}"`;
}

/** Match a default runtime import against the target's exact approved catalog components. */
export function matchCatalogImport(
	statement: ts.ImportDeclaration,
	fromPath: string,
	approved: readonly CompositionRequirement[]
): CompositionRequirement | undefined {
	const clause = statement.importClause;
	if (!clause || clause.isTypeOnly || !clause.name || clause.namedBindings) return undefined;
	if (!ts.isStringLiteral(statement.moduleSpecifier)) return undefined;
	const resolved = resolveImportPath(fromPath, statement.moduleSpecifier.text);
	if (!resolved || resolved === canonicalComponentPath(fromPath)) return undefined;
	const localName = clause.name.text;
	return approved.find(
		(req) => canonicalComponentPath(req.component) === resolved && req.name === localName
	);
}

/** Collect Svelte component tag names actually rendered in a parsed fragment. */
export function usedCatalogComponents(
	fragment: unknown,
	walk: (value: unknown, visit: (node: Record<string, unknown>) => void) => void
): Set<string> {
	const used = new Set<string>();
	walk(fragment, (n) => {
		if (n.type === 'Component' && typeof n.name === 'string') used.add(n.name);
	});
	return used;
}
