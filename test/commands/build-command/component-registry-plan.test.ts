import { describe, expect, test } from 'vitest';
import {
	markPlan,
	markSharedParts,
	sharedTarget,
	withPlanMarks
} from '../../../src/commands/development-tooling/build-command/componentRegistryPlan';
import { reconcileMatchingCrops } from '../../../src/commands/development-tooling/build-command/componentRegistryRelease';
import type { RegistryRow } from '../../../src/commands/development-tooling/build-command/componentRegistry.types';
import { layoutFiles } from './buildLayoutFixture';
import {
	fakeRegistry,
	hub,
	me,
	plannedRow,
	registryBuild,
	registryPlanFixture,
	registryRow
} from './componentRegistryFixture';

const existing = () => [registryRow('PageHeader', 'bgpgkd'), registryRow('StatusChip', 'xy6k6y')];

/** What the fixture plan's parts are against these rows of the list, by part name. */
function marks(rows: RegistryRow[], exists?: (path: string) => boolean) {
	const made = markPlan(registryPlanFixture(), rows, { page: me, package: hub, exists });
	return Object.fromEntries(made.map((mark) => [mark.part, mark.mark]));
}

describe('marking a plan against the shared-component list', () => {
	test('every part is reuse-existing, reuse-planned, new-shared or page-specific', () => {
		expect(marks([existing()[0], plannedRow('StatusChip', 'HubHomePage')])).toEqual({
			...{ HubListsPage: 'page-specific', Header: 'page-specific', 'Lists table': 'page-specific' },
			...{ 'Page header': 'reuse-existing', 'Status chip': 'reuse-planned' },
			...{ Pill: 'new-shared', 'List row': 'new-shared' }
		});
	});

	test('a mark names the component, its file, who builds it and the pin of an existing one', () => {
		const made = markPlan(registryPlanFixture(), existing(), { page: me, package: hub });
		expect(made.find((mark) => mark.part === 'Status chip')).toEqual({
			...{ part: 'Status chip', mark: 'reuse-existing', component: 'StatusChip', owner: 'xy6k6y' },
			...{ target: `${layoutFiles}/StatusChip.svelte` },
			...{ branch: 'build/integration-4dec', commit: 'c0de10' }
		});
		expect(made.find((mark) => mark.part === 'Pill')).toEqual({
			...{ part: 'Pill', mark: 'new-shared', component: 'Pill', owner: me },
			target: `${layoutFiles}/Pill.svelte`
		});
	});

	test('a part this page’s own plan proposed before is still its own; a failed one stays with its page', () => {
		expect(marks([plannedRow('Pill', me)]).Pill).toBe('new-shared');
		const failed = registryRow('Pill', 'HubHomePage', { status: 'FAIL', from: 'ref' });
		expect(marks([failed]).Pill).toBe('reuse-planned');
	});

	test('a component is the same one by package and file name, or by an alias the list gives it', () => {
		const alias = registryRow('FilterOptionButton', 'eqgpe2', { aliases: ['Pill'] });
		const made = markPlan(registryPlanFixture(), [alias], { page: me, package: hub });
		expect(made.find((mark) => mark.part === 'Pill')).toMatchObject({
			...{ mark: 'reuse-existing', component: 'FilterOptionButton', target: alias.target }
		});
		const desktop = 'packages/desktop/src/components/shared-primitives/Pill.svelte';
		expect(marks([registryRow('Pill', 'gwt3ee', { target: desktop })]).Pill).toBe('new-shared');
		expect(sharedTarget('packages/desktop', { name: 'Pill' })).toBe(desktop);
	});

	test('a section binds to an existing component the list names under the section’s own name', () => {
		const table = registryRow('ListTable', 'main', { aliases: ['HubListsListsTable'] });
		const made = markPlan(registryPlanFixture(), [table], { page: me, package: hub });
		expect(made.find((mark) => mark.part === 'Lists table')).toMatchObject({
			...{ mark: 'reuse-existing', component: 'ListTable', target: table.target }
		});
		expect(marks([]).Header).toBe('page-specific');
	});

	test('a shared file this checkout already holds is reused, not proposed again', () => {
		const held = (path: string) => path.endsWith('/Pill.svelte');
		expect(marks([], held)).toMatchObject({ Pill: 'reuse-existing', 'List row': 'new-shared' });
	});
});

describe('what a plan writes to the list', () => {
	test('every new-shared part is written as PLANNED under the page, and nothing else is', async () => {
		const list = fakeRegistry(existing());
		const made = await markSharedParts(list.as(me), registryPlanFixture(), {
			page: me,
			package: hub
		});
		expect(list.calls).toEqual([`plan ListRow ${me}`, `plan Pill ${me}`]);
		expect(list.rows.filter((row) => row.status === 'PLANNED').map((row) => row.owner)).toEqual([
			...[me, me]
		]);
		expect(made).toMatchObject({ schemaVersion: 1, page: me, package: hub });
		// Marked again, the plan writes nothing: its own planned parts are still its own.
		await markSharedParts(list.as(me), registryPlanFixture(), { page: me, package: hub });
		expect(list.calls).toHaveLength(2);
	});

	test('a part another plan wrote first in the same moment comes back reuse-planned', async () => {
		const list = fakeRegistry(existing(), ['Pill']);
		const made = await markSharedParts(list.as(me), registryPlanFixture(), {
			page: me,
			package: hub
		});
		expect(made.marks.find((mark) => mark.part === 'Pill')).toMatchObject({
			...{ mark: 'reuse-planned', owner: 'HubHomePage' }
		});
	});

	test('the marks go onto the plan’s parts, layout rows included, for the build to read', () => {
		const plan = registryPlanFixture();
		const made = markPlan(plan, existing(), { page: me, package: hub });
		const read = withPlanMarks(plan, { schemaVersion: 1, page: me, package: hub, marks: made });
		expect(read.layout?.[0]).toMatchObject({
			registry: { mark: 'reuse-existing', owner: 'bgpgkd' }
		});
		expect(read.shared.map((part) => part.registry?.mark)).toEqual([
			...['new-shared', 'new-shared', 'reuse-existing']
		]);
		expect(withPlanMarks(plan, undefined)).toBe(plan);
	});
});

describe('two pages whose plans share a component', () => {
	test('the second plan reuses the first plan’s PLANNED entry and the component is built once', async () => {
		const list = fakeRegistry(existing());
		const tasks = await registryBuild({ list, page: 'HubTasksPage', start: false });
		const lists = await registryBuild({ list, page: me, start: false });
		expect(tasks.marks.marks.find((mark) => mark.part === 'Pill')?.mark).toBe('new-shared');
		expect(lists.marks.marks.filter((mark) => mark.mark === 'reuse-planned')).toMatchObject([
			{ part: 'List row', owner: 'HubTasksPage' },
			{ part: 'Pill', owner: 'HubTasksPage' }
		]);
		// Built first, the second page pays for neither: it waits for the first page's one build.
		expect((await lists.again()).status).toBe('build-blocked');
		expect(lists.part('Pill').registry).toMatchObject({ state: 'wait', owner: 'HubTasksPage' });
		expect(lists.worked()).toEqual(['HubListsHeader']);
		// The first page's build makes each once and flips it to EXISTING, with its pin.
		expect((await tasks.again()).status).toBe('built');
		expect(tasks.modelCalls('Pill').filter((call) => call.startsWith('work '))).toHaveLength(1);
		expect(list.rows.find((row) => row.component === 'Pill')).toMatchObject({
			...{ status: 'EXISTING', owner: 'HubTasksPage', commit: 'ab12cd' }
		});
		// Continued, the second build uses them as they are: no model call for either, ever.
		expect((await lists.again()).status).toBe('built');
		expect([...lists.modelCalls('Pill'), ...lists.modelCalls('ListRow')]).toEqual([]);
		expect(lists.part('Pill').registry).toMatchObject({ state: 'reuse', owner: 'HubTasksPage' });
	});

	test('matches a differently named shared part against a PLANNED component with the same crop', async () => {
		const crop = '7'.repeat(64);
		const planned = { ...plannedRow('ComputerCard', 'HubNeedsYouPage'), crop };
		const selfReserved = { ...plannedRow('ComputerRow', 'VaultSettingsPage'), crop };
		const plan = {
			name: 'VaultSettingsPage',
			folder: '.',
			main: [{ name: 'VaultSettingsPage' }],
			shared: [{ name: 'Computer row', crop }]
		};
		const marked = markPlan(plan, [planned], { page: 'VaultSettingsPage', package: hub });
		expect(marked.find((m) => m.part === 'Computer row')).toMatchObject({
			mark: 'reuse-planned',
			component: 'ComputerCard',
			owner: 'HubNeedsYouPage'
		});
		const list = fakeRegistry([planned, selfReserved]);
		await reconcileMatchingCrops('.', list.as('VaultSettingsPage'), plan, {
			page: 'VaultSettingsPage',
			package: hub
		});
		expect(planned.aliases).toEqual(['ComputerRow']);
		expect(list.rows.find((row) => row.component === 'ComputerRow')).toBeUndefined();
	});
});
