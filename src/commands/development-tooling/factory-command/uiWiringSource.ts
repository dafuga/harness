// @harness-uid u_kw7hf3onif
import { parse, type AST } from 'svelte/compiler';
import ts from 'typescript';
import { z } from 'zod';
import { checkPageBoundary } from './uiLayoutBoundary';
import {
	approvedCatalogComponents,
	canonicalComponentPath,
	compositionSourceIssues,
	matchCatalogImport
} from './uiWiringComposition';
import { gallerySourceIssues } from './uiWiringGallery';
import { draftBindings } from './uiWiringDraft';
import { uiInstance } from './factoryUiProps';
import { catalogFixturePropShapeIssues, catalogPassedPropIssues } from './uiWiringCatalogPropShapes';
import { checkDlBaseStyleOverride, checkGlobalImportantChildOverride } from './uiBaseStylesheetRules';
import { checkHollowFormBundle } from './uiHollowFormChecks';
import { hollowFilterSourceIssues, planFilterRuleIssues } from './uiWiringFilterRules';
import { checkChatSharedParts, checkNoFixedAgentInChat } from './uiWiringChatSharedParts';
import { checkInventoryVisibilityAcrossViewports } from './uiWiringInventoryVisibility';
import { companionFileIssues, companionOwnerSveltePath } from './uiComponentCompanions';
import { literal, walk } from './uiWiringSourceAst';
import { checkPageRootStaticCss } from './uiWiringSourceCss';
import { checkStateFixturePropTypes } from './uiWiringSourceFixtures';
import { sourceBindings } from './uiWiringSourceBindings';
import { resolveLockedChildSources } from './uiWiringSafeComponentHref';
import type { ParentPassedInfo, UiWiringPlan } from './uiWiringSource.types';

export { walk, checkPageRootStaticCss, checkStateFixturePropTypes };

const wave = z.strictObject({
	files: z
		.array(z.strictObject({ path: z.string(), content: z.string().max(1048576) }))
		.min(1)
		.max(100)
});

function collectParentPassedInfo(
	files: ReadonlyArray<{ path: string; content: string }>,
	target: string,
	planBindings?: ReadonlyArray<{ component?: string }>
): ParentPassedInfo {
	const parentPassedByChild = new Map<string, Set<string>>();
	const parentPassedHrefsByChild = new Map<string, Set<string>>();
	const parentHasDynamicHrefByChild = new Set<string>();
	const directImportsByFile = new Map<string, Set<string>>();
	const allowedCatalog = approvedCatalogComponents(target, planBindings);
	for (const { path, content } of files) {
		if (!path.endsWith('.svelte')) continue;
		const ownerKey = canonicalComponentPath(path);
		try {
			const localImports = new Map<string, string>();
			for (const stmt of uiInstance(content)?.statements ?? []) {
				if (!ts.isImportDeclaration(stmt)) continue;
				const m = matchCatalogImport(stmt, path, allowedCatalog);
				if (m) localImports.set(m.name, canonicalComponentPath(m.component));
			}
			if (localImports.size) directImportsByFile.set(ownerKey, new Set(localImports.values()));
			if (!path.includes('/pages/') && !/Page\.svelte$/i.test(path)) continue;
			const parsedDoc = parse(content, { modern: true });
			walk(parsedDoc.fragment, (n) => {
				if (n.type !== 'Component' || typeof n.name !== 'string') return;
				const childPath = localImports.get(n.name);
				if (!childPath) return;
				const set = parentPassedByChild.get(childPath) ?? new Set<string>();
				const hrefSet = parentPassedHrefsByChild.get(childPath) ?? new Set<string>();
				for (const attr of (Array.isArray(n.attributes) ? n.attributes : []) as Array<Record<string, unknown>>) {
					if (attr?.type !== 'Attribute' || typeof attr.name !== 'string') continue;
					set.add(attr.name);
					if (attr.name === 'href') {
						const lit = literal(attr as unknown as AST.Attribute);
						if (lit) hrefSet.add(lit);
						else parentHasDynamicHrefByChild.add(childPath);
					}
				}
				parentPassedByChild.set(childPath, set);
				if (hrefSet.size) parentPassedHrefsByChild.set(childPath, hrefSet);
			});
		} catch {
			// Individual file parse errors are reported below.
		}
	}
	const descendantsByFile = new Map<string, Set<string>>();
	for (const [owner, direct] of directImportsByFile) {
		const seen = new Set<string>(direct);
		const queue = [...direct];
		while (queue.length) {
			const cur = queue.pop()!;
			for (const next of directImportsByFile.get(cur) ?? []) {
				if (!seen.has(next)) {
					seen.add(next);
					queue.push(next);
				}
			}
		}
		descendantsByFile.set(owner, seen);
	}
	return { parentPassedByChild, parentPassedHrefsByChild, parentHasDynamicHrefByChild, descendantsByFile };
}

function partitionCompanionFiles(
	files: ReadonlyArray<{ path: string; content: string }>,
	plannedSveltePaths: ReadonlySet<string>,
	seen: Set<string>,
	issues: string[]
) {
	const companionCssByOwner = new Map<string, string[]>();
	const svelteFiles: Array<{ path: string; content: string }> = [];
	for (const file of files) {
		const owner = companionOwnerSveltePath(file.path, plannedSveltePaths);
		if (owner) {
			if (seen.has(file.path)) issues.push('Duplicate component ' + file.path);
			seen.add(file.path);
			issues.push(...companionFileIssues(file.path, file.content));
			if (file.path.endsWith('.css')) {
				companionCssByOwner.set(owner, [...(companionCssByOwner.get(owner) ?? []), file.content]);
			}
			continue;
		}
		svelteFiles.push(file);
	}
	return { companionCssByOwner, svelteFiles };
}

function verifySingleSvelteFile(
	file: { path: string; content: string },
	plan: UiWiringPlan,
	approved: unknown,
	parentInfo: ParentPassedInfo,
	pinnedCatalogProps: ReadonlyMap<string, ReadonlySet<string>> | undefined,
	companionCss: string | undefined,
	lockedChildSources: ReadonlyMap<string, string>,
	issues: string[]
): void {
	const { path, content } = file;
	const bindings = plan.bindings.filter((b) => b.component === path);
	const expected = new Set(bindings.map((b) => b.kind + ' ' + b.prop));
	const routes = new Map<string, string[]>();
	for (const b of bindings) {
		if (b.kind !== 'route') continue;
		const href = b.route ?? b.step;
		routes.set(href, [...(routes.get(href) ?? []), 'route ' + b.prop]);
	}
	try {
		if (plan.kind === 'page' || /Page$/.test(plan.target)) {
			issues.push(...checkPageBoundary(content, walk, plan.bindings.map((b) => b.selector)));
		}
		const findings = approved
			? draftBindings(content, path, plan, { approved, walk, literal })
			: sourceBindings(content, expected, routes, {
					path,
					plan,
					pinnedProps: pinnedCatalogProps?.get(path),
					catalogPinnedProps: pinnedCatalogProps,
					parentPassedProps: parentInfo.parentPassedByChild.get(path),
					parentPassedHrefs: parentInfo.parentHasDynamicHrefByChild.has(path)
						? undefined
						: parentInfo.parentPassedHrefsByChild.get(path),
					descendantPaths: parentInfo.descendantsByFile.get(canonicalComponentPath(path)),
					companionCss,
					lockedChildSources
				});
		for (const issue of findings) issues.push(path + ' — ' + issue);
		issues.push(...checkDlBaseStyleOverride(path, content));
	} catch (error) {
		const detail = error instanceof Error && error.message.trim() ? error.message.trim() : '';
		issues.push(
			path +
				(detail
					? ' — ' + detail
					: approved
						? ' — Invalid Svelte syntax or unsupported $props pattern. Use typed object destructuring.'
						: ' — hand-written glue or unsupported component source')
		);
	}
}

export function verifyUi(
	plan: UiWiringPlan,
	code: unknown,
	approved?: unknown,
	pinnedCatalogProps?: ReadonlyMap<string, ReadonlySet<string>>,
	reusedPaths?: ReadonlySet<string>,
	lockedChildSources?: ReadonlyMap<string, string>
) {
	const issues = [...plan.issues];
	const paths = new Set(plan.bindings.map((b) => b.component));
	if (reusedPaths) for (const p of reusedPaths) paths.delete(p);
	const seen = new Set<string>();
	let files: z.infer<typeof wave>['files'];
	try {
		files = wave.parse(JSON.parse(z.string().parse(code))).files;
	} catch {
		return [...issues, 'Invalid UI file bundle. Expected JSON with Svelte files.'];
	}
	const allPaths = [...files.map((f) => f.path), ...(reusedPaths ?? [])];
	issues.push(...compositionSourceIssues(plan.target, allPaths));
	issues.push(...gallerySourceIssues(plan.target, allPaths));
	const parentInfo = collectParentPassedInfo(files, plan.target, plan.bindings);
	const resolvedLockedSources = resolveLockedChildSources(reusedPaths, lockedChildSources);
	const { companionCssByOwner, svelteFiles } = partitionCompanionFiles(files, new Set(paths), seen, issues);
	for (const file of svelteFiles) {
		if (reusedPaths?.has(file.path)) {
			issues.push(`${file.path} — Reused catalog component is read-only at plan commit and must not be rewritten in a page build`);
			continue;
		}
		if (seen.has(file.path)) issues.push('Duplicate component ' + file.path);
		seen.add(file.path);
		paths.delete(file.path);
		if (lockedChildSources?.has(file.path) && lockedChildSources.get(file.path) === file.content) {
			continue;
		}
		verifySingleSvelteFile(file, plan, approved, parentInfo, pinnedCatalogProps, companionCssByOwner.get(file.path)?.join('\n'), resolvedLockedSources, issues);
	}
	issues.push(...checkGlobalImportantChildOverride(files));
	if (!approved) {
		issues.push(...checkHollowFormBundle(files, plan));
		issues.push(...planFilterRuleIssues(plan));
		for (const file of svelteFiles) {
			if (lockedChildSources?.has(file.path) && lockedChildSources.get(file.path) === file.content) {
				continue;
			}
			issues.push(...hollowFilterSourceIssues(file.content, file.path, plan));
			issues.push(...checkChatSharedParts(file.path, file.content, plan).issues);
			issues.push(...checkNoFixedAgentInChat(file.path, file.content));
			issues.push(
				...checkInventoryVisibilityAcrossViewports(
					file.path,
					file.content,
					plan.inventory,
					companionCssByOwner.get(file.path)?.join('\n')
				)
			);
		}
		issues.push(...catalogFixturePropShapeIssues(process.cwd(), plan));
		issues.push(...catalogPassedPropIssues(process.cwd(), plan, files));
	}
	for (const path of paths) issues.push('Missing component ' + path);
	return [...new Set(issues)].slice(0, 100);
}
