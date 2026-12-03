import { describe, expect, test } from 'vitest';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import { composeFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partUses';
import { buildPlanFixture, fakePorts, receiptFixture } from './buildTaskFixture';

const shared = 'packages/hub/src/components/shared-primitives';
const sidebar = `${shared}/Sidebar.svelte`;
const page = 'packages/hub/src/routes/lists/+page.svelte';

/** The Lists plan with a sidebar that two sections use: a shared layout part, as the plan is assumed to name it. */
function layoutPlan() {
	const plan = buildPlanFixture();
	const side = {
		name: 'Sidebar',
		description: 'The app sidebar',
		usedBy: ['Header', 'Lists table']
	};
	return { ...plan, shared: [...plan.shared, { ...side, kind: 'layout' }] };
}

/** The check of each part task the build queued, by task id. */
async function checks() {
	const fake = fakePorts();
	const plan = layoutPlan();
	const fixed = { rows: 'plan/part-rows.json', hash: 'ab12', out: '/tested' };
	const names = [...plan.main, ...plan.shared].map((part) => part.name);
	const rows = JSON.stringify({ parts: names.map((part) => ({ part, rows: [] })), page: [] });
	const ports = {
		...fake.ports,
		judge: async () => fixed,
		source: async (path: string) => (path === fixed.rows ? rows : '<p>part</p>')
	};
	await runTaskBuild(receiptFixture(plan), plan, ports, async () => undefined);
	const argv = (input: Record<string, unknown>) => (input.check as { argv: string[] }).argv;
	return new Map(fake.added.map((input) => [String(input.id), argv(input)]));
}
const after = (argv: string[], flag: string) => argv[argv.indexOf(flag) + 1];

describe('the check of a part that uses a shared layout part', () => {
	test('every user is told to use the one shared component, and none else is', async () => {
		const argv = await checks();
		const named = JSON.stringify([['Sidebar', sidebar]]);
		for (const user of ['hub-lists-header', 'hub-lists-lists-table']) {
			const check = argv.get(`build-zv81my49pj-${user}`)!;
			expect(after(check, '--layouts')).toBe(named);
			expect(after(check, '--uses').split(',')).toContain(sidebar);
		}
		// The sidebar itself is judged as the layout part it is; a part that uses none names none.
		expect(after(argv.get('build-zv81my49pj-sidebar')!, '--kind')).toBe('layout');
		expect(argv.get('build-zv81my49pj-sidebar')).not.toContain('--layouts');
		expect(argv.get('build-zv81my49pj-hub-lists-page')).not.toContain('--layouts');
	});
});

describe('a shared layout part in the source and in the rendered page', () => {
	const uses = 'every page uses the same one and none draws';

	test('a source that does not import and render it is told which shared component it is', () => {
		const own = '<nav><a href="#home">Home</a></nav>';
		expect(composeFailures(own, page, [sidebar], [sidebar])).toEqual([
			{
				...{ row: sidebar, check: 'compose', viewport: 'source' },
				expected: `the shared layout component Sidebar.svelte is imported and rendered: ${uses} its own`,
				seen: 'no import of it: drawn again inline or left out'
			}
		]);
		const honest = `<script>import Sidebar from '$components/shared-primitives/Sidebar.svelte';</script><Sidebar />`;
		expect(composeFailures(honest, page, [sidebar], [sidebar])).toEqual([]);
		// A child that is no layout part keeps the words it had.
		expect(composeFailures(own, page, [sidebar])[0].expected).toBe(
			'Sidebar.svelte is imported and rendered: the plan builds this part from it'
		);
	});
});
