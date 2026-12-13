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
import type {
	CompositionBindingRow,
	CompositionRequirement,
	CompositionSpec
} from './uiWiringComposition.types';
import { galleryIssues } from './uiWiringGallery';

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
const req = (name: string, component: string, role: string): CompositionRequirement => ({
	name,
	component,
	role
});
const specs: CompositionSpec[] = [
	{
		page: 'HubTasksPage',
		required: [
			heading,
			req('HubHomeBoardCards', hubHome + 'HubHomeBoardCards.svelte', 'the task list (TaskList)')
		]
	},
	{
		page: 'HubProjectsPage',
		required: [
			heading,
			req(
				'HubHomeProjectCard',
				hubHome + 'HubHomeProjectCard.svelte',
				'each project card (ProjectCard)'
			)
		]
	},
	{
		page: 'HubPlansPage',
		required: [
			heading,
			req('HubHomePlans', hubHome + 'HubHomePlans.svelte', 'the grouped plan list (PlanCard list)')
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
	const wanted = suffix(requirement.component);
	return paths.some(
		(p) =>
			canonicalComponentPath(p) === canonicalComponentPath(requirement.component) ||
			suffix(p) === wanted
	);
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
