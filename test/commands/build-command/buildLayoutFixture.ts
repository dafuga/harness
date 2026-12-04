import type {
	PlanPart,
	PublishedPlan
} from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { buildPlanFixture } from './buildTaskFixture';

/** The folder the Hub's shared layout components stand in. */
export const layoutFiles = 'packages/hub/src/components/shared-primitives';

/** A row of a plan run's `result.layout`, as `harness plan page` publishes it (PR #829). */
export function layoutRow(id: string, name: string, more: Partial<PlanPart> = {}): PlanPart {
	const role = name.toLowerCase().replace(/ /g, '-');
	return {
		...{ id, layoutRole: role, kind: 'layout', name, description: `Shared ${name}.` },
		...{ usedBy: ['HubListsPage'], decision: 'new', elementId: 'e1', backdrop: false },
		...{ image: `layout-${id}.png` },
		...more
	};
}

/**
 * The Lists plan as a dialog page's plan has its layout parts: the sidebar of the Home page,
 * drawn behind this page only; a top bar, which no build makes since 3 Dec 2026; a phone tab
 * bar the app already has; a dialog frame no page has yet; and the page header the Home page's
 * plan also has.
 */
export function layoutPlanFixture(layout?: PlanPart[]): PublishedPlan {
	const home = (id: string) => ({ decision: 'reuse', designMatch: `HubHomePage/${id}` });
	const rows = [
		layoutRow('Sidebar', 'Sidebar', { ...home('Sidebar'), backdrop: true }),
		layoutRow('TopBar', 'Top bar', {
			...home('TopBar'),
			source: `${layoutFiles}/HubTopBar.svelte`
		}),
		layoutRow('PhoneTabBar', 'Phone tab bar', {
			decision: 'reuse',
			source: `${layoutFiles}/HubTabBar.svelte`
		}),
		layoutRow('DialogFrame', 'Dialog frame'),
		layoutRow('PageHeader', 'Page header', home('PageHeader'))
	];
	return { ...buildPlanFixture(), layout: layout ?? rows };
}

/** The layout files an earlier page's build left in the tree, and the app's own bars. */
export const builtBefore = (path: string) =>
	['Sidebar.svelte', 'PageHeader.svelte', 'HubTopBar.svelte', 'HubTabBar.svelte'].some((file) =>
		path.endsWith(file)
	);

const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
const element = (id: string, parent: string, rect: ReturnType<typeof box>) => ({
	...{ id, parent, tag: 'div', role: '', label: '', text: '', rect }
});

/**
 * The design tree of a page in the app's shell, as a plan run's `elements.json` has it, at the
 * size the plan measured: a sidebar beside the main area, whose header holds the title, and a
 * dialog over them with a header of its own above its body.
 */
export const shellGeometry = {
	viewport: { width: 1440, height: 960 },
	elements: [
		element('e1', '-', box(0, 0, 1440, 898)),
		element('e2', 'e1', box(0, 0, 220, 898)),
		element('e3', 'e1', box(220, 0, 1220, 898)),
		{ ...element('e4', 'e3', box(244, 16, 200, 28)), tag: 'h1', text: 'Lists' },
		element('e10', '-', box(920, 0, 520, 960)),
		element('e11', 'e10', box(921, 0, 519, 89)),
		{ ...element('e12', 'e11', box(945, 22, 164, 28)), tag: 'h2', text: 'Scheduled' },
		element('e13', 'e10', box(921, 88, 519, 872)),
		{ ...element('e14', 'e13', box(945, 104, 73, 35)), tag: 'p', text: 'Three are due' }
	]
};

/** The layout rows of that tree: every layout part of a page, each at its own element. */
export const shellRows = (more: Record<string, Partial<PlanPart>> = {}) =>
	[
		layoutRow('Sidebar', 'Sidebar', { elementId: 'e2' }),
		layoutRow('DialogFrame', 'Dialog frame', { elementId: 'e10' }),
		layoutRow('PageHeader', 'Page header', { elementId: 'e11' })
	].map((row) => ({ ...row, ...more[row.id!] }));
