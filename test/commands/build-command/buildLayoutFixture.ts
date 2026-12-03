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
 * drawn behind this page only; a top bar the app already has; a dialog frame no page has yet;
 * and the page header the Home page's plan also has.
 */
export function layoutPlanFixture(layout?: PlanPart[]): PublishedPlan {
	const home = (id: string) => ({ decision: 'reuse', designMatch: `HubHomePage/${id}` });
	const rows = [
		layoutRow('Sidebar', 'Sidebar', { ...home('Sidebar'), backdrop: true }),
		layoutRow('TopBar', 'Top bar', {
			decision: 'reuse',
			source: `${layoutFiles}/HubTopBar.svelte`
		}),
		layoutRow('DialogFrame', 'Dialog frame'),
		layoutRow('PageHeader', 'Page header', home('PageHeader'))
	];
	return { ...buildPlanFixture(), layout: layout ?? rows };
}

/** The layout files an earlier page's build left in the tree, and the app's own top bar. */
export const builtBefore = (path: string) =>
	['Sidebar.svelte', 'PageHeader.svelte', 'HubTopBar.svelte'].some((file) => path.endsWith(file));
