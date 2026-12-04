import { describe, expect, test } from 'vitest';
import {
	judgedPlan,
	withLayoutParts
} from '../../../src/commands/development-tooling/build-command/buildLayoutPlan';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import type { ExistingVerdict } from '../../../src/commands/development-tooling/build-command/buildLayout.types';
import type { BuildPart } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { builtBefore, layoutFiles, layoutPlanFixture, layoutRow } from './buildLayoutFixture';
import { fakePorts, receiptFixture } from './buildTaskFixture';

const seen: ExistingVerdict = { passed: true, detail: '3 rows seen' };

/**
 * A build of the layout plan on fake effects: `exists` is the tree, `existing` the tester's
 * verdict on a component that is there, `parts` the value of `--parts`.
 */
async function built({
	exists = builtBefore,
	existing = seen,
	plan = layoutPlanFixture(),
	parts = undefined as string | undefined
} = {}) {
	const fake = fakePorts();
	const judged: string[] = [];
	const gated: (string[] | undefined)[] = [];
	const fixed = { rows: 'plan/part-rows.json', hash: 'ab12', out: '/tested' };
	const names = judgedPlan(plan)
		.shared.concat(plan.main)
		.map((part) => part.name);
	const rows = { parts: names.map((part) => ({ part, rows: [] })), page: [] };
	const ports = {
		...fake.ports,
		// The gates weigh the parts the build names to its judge.
		judge: async (_: unknown, scope?: { parts?: string[] }) => (gated.push(scope?.parts), fixed),
		// The fixed rows name every part; a part's file is whatever was landed or was there.
		source: async (path: string) => (path === fixed.rows ? JSON.stringify(rows) : '<p>part</p>'),
		judgeExisting: async (_: unknown, part: BuildPart) => (judged.push(part.target), existing)
	};
	const receipt = receiptFixture(plan, { exists, ...(parts ? { parts } : {}) });
	const result = await runTaskBuild(receipt, plan, ports, async () => undefined);
	const part = (name: string) => result.taskBuild!.parts.find((row) => row.name === name)!;
	const calls = fake.calls.map((call) => call.split(' ').slice(0, 3).join(' '));
	return { result, part, calls, judged, gated };
}
const worked = (calls: string[]) => calls.filter((call) => /^(work|land|register)/.test(call));

describe('shared layout parts in a build', () => {
	test("the plan's layout rows are parts of the layout kind, before every other part", () => {
		const { parts } = receiptFixture(layoutPlanFixture(), { exists: builtBefore }).taskBuild!;
		expect(parts.map((part) => `${part.kind} ${part.component}`)).toEqual([
			'layout Sidebar',
			'layout PhoneTabBar',
			'layout DialogFrame',
			'layout PageHeader',
			'component Pill',
			'component ListRow',
			'section HubListsHeader',
			'section HubListsListsTable',
			'page HubListsPage'
		]);
		// Each is the one file of its id, or the file the plan names.
		expect(parts.slice(0, 4).map((part) => part.target)).toEqual([
			`${layoutFiles}/Sidebar.svelte`,
			`${layoutFiles}/HubTabBar.svelte`,
			`${layoutFiles}/DialogFrame.svelte`,
			`${layoutFiles}/PageHeader.svelte`
		]);
		// The page composes its own layout parts; the sidebar is behind it, a landmark of another page.
		const page = parts.at(-1)!;
		const mine = ['Phone tab bar', 'Dialog frame', 'Page header'];
		expect(page.uses).toEqual(expect.arrayContaining(mine));
		expect(page.uses).not.toContain('Sidebar');
	});

	test('a top bar is never a part: it is listed once as dropped, and no part uses it', () => {
		const build = receiptFixture(layoutPlanFixture(), { exists: builtBefore }).taskBuild!;
		const dropped = { part: 'Top bar', reason: 'Top bar dropped by decision' };
		expect(build.dropped).toEqual([{ ...dropped, target: `${layoutFiles}/HubTopBar.svelte` }]);
		expect(JSON.stringify(build.parts)).not.toMatch(/Top ?bar/i);
		// One the plan would have had an earlier page build first asks for no such build either.
		const none = receiptFixture(layoutPlanFixture(), { exists: () => false }).taskBuild!;
		expect(none.parts.filter((part) => part.refusal).map((part) => part.name)).toEqual([
			...['Sidebar', 'Phone tab bar', 'Page header']
		]);
		expect(JSON.stringify(none.parts)).not.toMatch(/Top ?bar/i);
	});
});

describe('a build of a plan with layout parts', () => {
	test('a new layout part is built once, first; one that is there is judged, not built', async () => {
		const { calls, part, judged, result } = await built();
		expect(worked(calls).slice(0, 4)).toEqual([
			'register DialogFrame,Pill,ListRow,HubListsHeader,HubListsListsTable,HubListsPage',
			'work build-zv81my49pj hub.DialogFrame',
			'land DialogFrame',
			'work build-zv81my49pj hub.Pill'
		]);
		expect(
			calls.filter((call) => call.includes('DialogFrame') && call.startsWith('work'))
		).toHaveLength(1);
		expect(judged).toEqual([`${layoutFiles}/HubTabBar.svelte`, `${layoutFiles}/PageHeader.svelte`]);
		expect(part('Page header')).toMatchObject({
			existing: { match: 'HubHomePage/PageHeader' },
			way: 'script-wire',
			stages: [
				{
					...{ stage: 'tester', result: 'pass', costUsd: 0 },
					detail: `existing ${layoutFiles}/PageHeader.svelte (the HubHomePage/PageHeader layout) matches its design: 3 rows seen`
				}
			]
		});
		// Behind this page only: it is there, shared, and neither built nor judged here.
		expect(part('Sidebar')).toMatchObject({ reused: true, stages: [] });
		expect(result.status).toBe('built');
	});
});

describe('a layout part the build may not make', () => {
	const none = () => false;

	test("one an earlier page has, not yet built here, stops as that page's to build first", async () => {
		const { calls, part, result, judged } = await built({ exists: none });
		const first = (id: string) =>
			`The plan uses the shared ${id === 'Sidebar' ? 'Sidebar' : 'Page header'} layout of HubHomePage (HubHomePage/${id}), but ${layoutFiles}/${id}.svelte is not in this checkout: build HubHomePage layout first (harness build page HubHomePage). This build makes no second copy of it.`;
		for (const [name, id] of [
			['Sidebar', 'Sidebar'],
			['Page header', 'PageHeader']
		])
			expect(part(name).stages).toMatchObject([
				{ stage: 'contracts', result: 'fail', cause: 'contract', costUsd: 0, detail: first(id) }
			]);
		// Nothing is registered, written, worked or judged for them; the new frame is still built.
		expect(worked(calls).join(' ')).not.toMatch(/Sidebar|PageHeader/);
		expect(worked(calls)).toContain('work build-zv81my49pj hub.DialogFrame');
		expect(judged).toEqual([]);
		expect(part('HubListsPage').stages).toEqual([]);
		expect(result).toMatchObject({ status: 'build-blocked', costUsd: 2.5 });
	});

	test('an existing one that differs keeps that row and is then extended for this page', async () => {
		const differs =
			'layout-PhoneTabBar.png [picture] expected: background rgb(250,252,254) (white) behind the content, as the design crop draws it; seen: background rgb(117,82,0) (dark brown)';
		const { result, part, calls, judged } = await built({
			existing: { passed: false, detail: differs }
		});
		expect(part('Phone tab bar').stages[0]).toMatchObject({
			...{ stage: 'tester', result: 'fail', cause: 'differs', costUsd: 0 },
			detail: `existing component differs from the design: ${layoutFiles}/HubTabBar.svelte: ${differs}`
		});
		expect(judged).toHaveLength(2);
		// The additive edit is a first try of its task, not a retry of the script's judgement.
		expect(calls.filter((call) => call.startsWith('retry'))).toEqual([]);
		expect(worked(calls)).toContain('work build-zv81my49pj hub.PhoneTabBar');
		expect(result.status).toBe('built');
	});
});

describe('a build of selected layout parts', () => {
	const none = () => false;

	test('layout parts are selected by their plan names, gated alone, and a missing one still stops', async () => {
		const run = await built({ exists: none, parts: 'Sidebar, Phone tab bar' });
		expect(run.result.taskBuild!.selected).toEqual(['Sidebar', 'Phone tab bar']);
		// The gates weigh the two selected parts and what they use: nothing else of the page.
		expect(run.gated).toEqual([['Sidebar', 'Phone tab bar']]);
		expect(run.part('Sidebar').stages).toMatchObject([
			{
				...{ stage: 'contracts', result: 'fail', cause: 'contract', costUsd: 0 },
				detail: `The plan uses the shared Sidebar layout of HubHomePage (HubHomePage/Sidebar), but ${layoutFiles}/Sidebar.svelte is not in this checkout: build HubHomePage layout first (harness build page HubHomePage). This build makes no second copy of it.`
			}
		]);
		expect(run.part('Phone tab bar').stages[0].detail).toBe(
			`The plan uses the shared Phone tab bar layout an earlier page built, but ${layoutFiles}/HubTabBar.svelte is not in this checkout: build the page that shows it first, or plan this page again (harness plan page). This build makes no second copy of it.`
		);
		// Nothing was registered, worked or judged; the parts outside the selection were not started.
		expect(worked(run.calls)).toEqual([]);
		expect(run.judged).toEqual([]);
		expect(run.part('Dialog frame').stages).toEqual([]);
		expect(run.result).toMatchObject({ status: 'build-blocked', costUsd: 0 });
	});

	test("a layout part the plan adapts is not edited by a page's build", async () => {
		const plan = layoutPlanFixture([
			layoutRow('PhoneTabBar', 'Phone tab bar', { decision: 'adapt' })
		]);
		const { part, calls } = await built({ plan });
		expect(part('Phone tab bar').stages[0].detail).toBe(
			`The plan adapts the shared Phone tab bar layout at ${layoutFiles}/PhoneTabBar.svelte; a layout every page uses changes only with a change plan of its own. Plan it as reuse or new (harness plan page).`
		);
		expect(worked(calls).join(' ')).not.toContain('PhoneTabBar');
	});
});

describe('the plan as its readers meet it', () => {
	test('layout rows are shared parts of the layout kind; the judge leaves out those behind the page', () => {
		const plan = layoutPlanFixture();
		const read = withLayoutParts(plan);
		expect(read.shared.slice(0, 4).map((part) => [part.name, part.kind, part.usedBy])).toEqual([
			['Sidebar', 'layout', []],
			['Phone tab bar', 'layout', ['HubListsPage']],
			['Dialog frame', 'layout', ['HubListsPage']],
			['Page header', 'layout', ['HubListsPage']]
		]);
		expect(withLayoutParts(read)).toBe(read);
		// The top bar is in neither: the plan as it is read names it once, as dropped.
		expect(read.dropped?.map((row) => row.name)).toEqual(['Top bar']);
		expect(judgedPlan(plan).shared.map((part) => part.name)).toEqual([
			...['Phone tab bar', 'Dialog frame', 'Page header'],
			...plan.shared.map((part) => part.name)
		]);
		// A plan from before layout parts is read as it is.
		const older = layoutPlanFixture([]);
		expect(withLayoutParts(older)).toBe(older);
	});
});
