import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { approvedScreen } from './build-plan-split-fixture';
import { runHarness } from './cli';

const repoRoot = process.cwd();
const hubWorkHtmlPath = join(repoRoot, 'designs/hub-work-dialog/Desktop.html');

const hubLibraryPrimitives = [
	{ component: 'Sidebar', aliases: [] },
	{ component: 'DialogFrame', aliases: [] },
	{ component: 'PageHeader', aliases: [] },
	{ component: 'ItemList', aliases: [] },
	{ component: 'CanvasListRow', aliases: [] },
	{ component: 'StatusBadge', aliases: [] },
	{ component: 'StatusFilterChip', aliases: [] },
	{ component: 'TextButton', aliases: ['ActionButton'] },
	{ component: 'IconOnlyCloseButton', aliases: ['CloseIconButton'] }
];

async function seedHubWorkLibrary(root: string) {
	const dir = join(root, 'packages/hub/src/components/shared-primitives');
	await mkdir(dir, { recursive: true });
	const components = [];
	for (const item of hubLibraryPrimitives) {
		const target = `packages/hub/src/components/shared-primitives/${item.component}.svelte`;
		await writeFile(join(root, target), `<!-- ${item.component} -->\n<div></div>\n`);
		components.push({
			component: item.component,
			target,
			files: [target],
			owner: 'HubShared',
			status: 'EXISTING',
			branch: 'build/integration-4dec',
			commit: '019f6a2000000000000000000000000000000000',
			at: '2026-12-06T20:51:00.000Z',
			...(item.aliases.length ? { aliases: item.aliases } : {})
		});
	}
	await writeFile(
		join(root, 'harness.build.json'),
		JSON.stringify({ app: { package: 'packages/hub' } }, null, '\t') + '\n'
	);
	await writeFile(
		join(root, 'harness.build.registry.json'),
		JSON.stringify({ schemaVersion: 1, components }, null, '\t') + '\n'
	);
}

function visionStepsFor(names: string[]) {
	const steps: Record<string, unknown> = {};
	for (let i = 0; i < names.length; i += 5) {
		steps['vision-check-0-' + i] = {
			items: names
				.slice(i, i + 5)
				.map((name) => ({ name, problem: 'none', reason: 'Visible design content' }))
		};
	}
	return steps;
}

const hubWorkSections = [
	{
		name: 'Work list toolbar',
		description:
			"The top row of the dialog body, placed directly above the work list. It holds the ordering choices 'Soonest first' and 'By project', followed by a 'Show done' option."
	},
	{
		name: 'Work list',
		description:
			"The main content area below the toolbar. It groups five repeated work items, each showing a title, a 'project · owner · status' line, and a due label."
	}
];

const hubWorkShared = [
	{
		name: 'TextButton',
		description:
			'Text option buttons for the work list sort order, Soonest first and By project, shown side by side as a two-option group.',
		usedBy: ['Work list toolbar'],
		decision: 'adapt',
		library: 'TextButton'
	},
	{
		name: 'StatusFilterChip',
		description: 'Show done chip in the toolbar that toggles whether completed work items are shown.',
		usedBy: ['Work list toolbar'],
		decision: 'reuse',
		library: 'StatusFilterChip'
	},
	{
		name: 'ItemList',
		description: 'Container that stacks the work item rows in the work list.',
		usedBy: ['Work list', 'ExamplePage'],
		decision: 'reuse',
		library: 'ItemList'
	},
	{
		name: 'CanvasListRow',
		description: 'Work item row with a title, a project · owner · status line, and a trailing due-time badge.',
		usedBy: ['Work list', 'ExamplePage'],
		decision: 'reuse',
		library: 'CanvasListRow'
	},
	{
		name: 'StatusBadge',
		description: 'Trailing due-time badge on each work item row, such as Due now, in 25m, in 1h, in 6h, or tomorrow 07:00.',
		usedBy: ['Work list'],
		decision: 'reuse',
		library: 'StatusBadge'
	},
	{
		name: 'DayChip',
		description: 'Small chip at the trailing edge of each work row showing a short day label such as tomorrow, Mon, Tue, Wed, or Thu.',
		usedBy: ['ExamplePage', 'Work list'],
		decision: 'new',
		library: ''
	}
];

const hubWorkElementItems = [
	{ name: 'Work list toolbar', ids: ['e198'] },
	{ name: 'Work list', ids: ['e204', 'e209', 'e214', 'e219', 'e224'] },
	{ name: 'TextButton', ids: ['e200', 'e201'] },
	{ name: 'StatusFilterChip', ids: ['e202'] },
	{ name: 'ItemList', ids: ['e203'] },
	{ name: 'CanvasListRow', ids: ['e204'] },
	{ name: 'StatusBadge', ids: ['e208'] },
	{ name: 'DayChip', ids: ['e238'] }
];

function hubWorkReplies() {
	const all = ['ExamplePage', ...hubWorkSections.map((s) => s.name), ...hubWorkShared.map((s) => s.name)];
	return {
		data: {
			data: [
				{
					name: 'Work items data source',
					description: 'Supplies work items with title, project, owner, status, due time, and done flag.',
					usedBy: ['ExamplePage']
				}
			]
		},
		main: { sections: hubWorkSections },
		shared: { components: hubWorkShared },
		'elements-0': { items: hubWorkElementItems },
		'parts-sheet-review': { passed: true, findings: [] },
		...visionStepsFor(all)
	};
}

export async function runHubWorkFixturePlan(root: string, git: (...args: string[]) => string) {
	const html = (await readFile(hubWorkHtmlPath, 'utf8')).replace('overdue 20m', 'Due now');
	await seedHubWorkLibrary(root);
	const env = await approvedScreen(root, git, html);
	const folder = join(root, 'fixture-replies-hub-work');
	await mkdir(folder, { recursive: true });
	for (const [stage, output] of Object.entries(hubWorkReplies())) {
		const costUsd = stage === 'parts-sheet-review' ? 0.012 : 0;
		const step = {
			inputs: { prompt: 'recorded' },
			measurement: { model: 'claude-haiku-5-5', costUsd },
			output
		};
		await writeFile(join(folder, 'step-' + stage + '-1.json'), JSON.stringify(step));
	}
	return runHarness(['plan', 'page', 'ExamplePage', '--mock', '--replies', folder, '--json'], root, false, env);
}
