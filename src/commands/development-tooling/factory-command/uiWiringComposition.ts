// @harness-uid u_kw7hf3onif
// Hub page composition contract (reuse-first). Every Hub page is composed
// of catalog components: SectionHeading owns the heading region, CardFrame
// frames simple row regions, and each list page binds its rows to the real
// catalog card/list component (HubAgentCard, HubHomeProjectCard,
// HubHomePlans, HubHomeBoardCards, HubHomeChoices, ReminderGroupCard).
// A plan or bundle that binds everything to the page file itself is a
// monolith and is rejected. Shared primitives live in the portable built
// tree; both the packages/hub and packages/reports built prefixes are
// accepted while the move completes.
import { posix } from 'node:path';
import ts from 'typescript';
import type {
	CompositionBindingRow,
	CompositionRequirement,
	CompositionSpec
} from './uiWiringComposition.types';
import { galleryIssues, gallerySpecFor } from './uiWiringGallery';

export type { CompositionBindingRow, CompositionRequirement, CompositionSpec };

const built = 'packages/reports/src/built/components/shared-primitives/';
const hubHome = 'packages/reports/src/components/projects-sessions/hub-home/';
const heading: CompositionRequirement = {
	name: 'SectionHeading',
	component: built + 'SectionHeading.svelte',
	role: 'the page heading and its muted group labels'
};
const cardFrame: CompositionRequirement = {
	name: 'CardFrame',
	component: built + 'CardFrame.svelte',
	role: 'the framed card region with heading, count and rows'
};
const builtRoot = 'packages/reports/src/built/components/';
const req = (
	name: string,
	component: string,
	role: string,
	alt?: { name: string; component: string }
): CompositionRequirement => ({
	name,
	component,
	role,
	...(alt ? { alt } : {})
});
const specs: CompositionSpec[] = [
	{
		page: 'HubTasksPage',
		required: [
			heading,
			req('HubHomeBoardCards', hubHome + 'HubHomeBoardCards.svelte', 'the task list (TaskList)', {
				name: 'TaskCard',
				component: builtRoot + 'TaskCard.svelte'
			})
		]
	},
	{
		page: 'HubProjectsPage',
		required: [
			heading,
			req(
				'HubHomeProjectCard',
				hubHome + 'HubHomeProjectCard.svelte',
				'each project card (ProjectCard)',
				{ name: 'ProjectCard', component: builtRoot + 'ProjectCard.svelte' }
			)
		]
	},
	{
		page: 'HubPlansPage',
		required: [
			heading,
			req('HubHomePlans', hubHome + 'HubHomePlans.svelte', 'the grouped plan list (PlanCard list)', {
				name: 'PlanCard',
				component: builtRoot + 'PlanCard.svelte'
			})
		]
	},
	{
		page: 'HubAgentsPage',
		required: [
			heading,
			req('HubAgentCard', hubHome + 'HubAgentCard.svelte', 'each agent card (AgentCard)')
		]
	},
	{ page: 'HubScheduledPage', required: [heading, cardFrame] },
	{ page: 'HubVaultPage', required: [heading, cardFrame] },
	{ page: 'HubProjectDetailPage', required: [heading, cardFrame] },
	{ page: 'HubTaskDetailPage', required: [heading, cardFrame] },
	{ page: 'HubSettingsPage', required: [heading, cardFrame] },
	{
		page: 'HubRemindersPage',
		required: [
			heading,
			req('ReminderGroupCard', built + 'ReminderGroupCard.svelte', 'each reminder group')
		]
	},
	{
		page: 'HubNeedsYouAnswerPage',
		required: [
			heading,
			req('HubHomeChoices', hubHome + 'HubHomeChoices.svelte', 'the answer options (OptionChoice)')
		]
	},
	{ page: 'HubNeedsYouListPage', required: [heading, cardFrame] }
];

export function canonicalComponentPath(path: string): string {
	return path.replace('packages/hub/src/built/', 'packages/reports/src/built/');
}
function pageKey(target: string): string {
	return target.replace(/^Hub/, '').replace(/Page$/, '').toLowerCase();
}
export function compositionSpecFor(target: string): CompositionSpec | undefined {
	const name = target.trim();
	// Only explicit Hub page names compose; bare sample names (TaskDetail,
	// Cart) used by generic wiring fixtures pass through unchanged.
	if (!/^Hub/.test(name) && !/Page$/.test(name)) return undefined;
	const key = pageKey(name);
	return specs.find((s) => pageKey(s.page) === key);
}
export function isCompositionTarget(target: string): boolean {
	return compositionSpecFor(target) !== undefined;
}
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
	return [...baseIssues, ...galleryIssues(target, rows)];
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

/** Build prompt hook: compose catalog components, never a monolith page. */
export function compositionPromptText(target: string): string {
	const spec = compositionSpecFor(target);
	if (!spec) return '';
	return [
		'Hub page composition (reuse-first; a monolith page that repeats catalog markup inline is rejected):',
		...spec.required.map(
			(r) =>
				`- Compose ${r.name} (${canonicalComponentPath(r.component)}) for ${r.role}; bind its planned props to ${r.name} and emit it as its own file in the bundle.`
		),
		'- The page file renders its heading and cards through those catalog components instead of repeating their markup. Reuse the catalog component; do not re-declare its region on the page component.'
	].join('\n');
}

/** Exact approved catalog components for a target across Hub and gallery specs. */
export function approvedCatalogComponents(target: string): CompositionRequirement[] {
	const base = [
		...(compositionSpecFor(target)?.required ?? []),
		...(gallerySpecFor(target)?.required ?? [])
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
	if (specifier.startsWith('packages/')) return canonicalComponentPath(specifier);
	return undefined;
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
