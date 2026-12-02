import { describe, expect, test } from 'vitest';
import { taskInputSchema } from '../../../src/repositories/agents-providers/module-task-repository/taskSchemas';
import {
	buildTaskInput,
	checkArgv
} from '../../../src/commands/development-tooling/build-command/buildTaskInput';
import { newTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import { mockTaskRunner } from '../../../src/commands/development-tooling/build-command/mockTaskRunner';
import { buildPlanFixture } from './buildTaskFixture';

const target = 'packages/hub/src/routes/lists/+page.svelte';

const build = () =>
	newTaskBuild('zv81my49pj', buildPlanFixture(), target, {
		codeModel: 'claude-haiku-5-5',
		intelligence: 'medium',
		exists: () => false
	});

describe('build task input', () => {
	test('a planned page becomes a task the queue accepts', () => {
		const plan = buildPlanFixture();
		const built = build();
		const page = built.parts.at(-1)!;
		expect(built).toMatchObject({ feature: 'build-zv81my49pj', worker: 'build-zv81my49pj' });
		const input = taskInputSchema.parse(buildTaskInput(plan, built, page, 'hub.page.lists'));
		expect(input).toMatchObject({
			id: 'build-zv81my49pj-hub-lists-page',
			module: 'hub.page.lists',
			model: 'claude-haiku-5-5',
			intelligence: 'medium',
			assignee: 'build-zv81my49pj',
			verificationFiles: ['packages/hub/test/routes/hub-lists-page.test.ts'],
			check: {
				argv: [
					'bun',
					'run',
					'--cwd',
					'packages/hub',
					'test:unit',
					'test/routes/hub-lists-page.test.ts'
				]
			}
		});
		expect(input.wantedContract?.inputs.map((row) => row.name)).toEqual(['openLists', 'itemCount']);
		expect(input.instructions).toContain(`${plan.folder}/artboard-0.png`);
		expect(input.instructions).toContain('designs/pages/HubListsPage/desktop.html');
		// The phone artboard is a layout of its own, not the desktop layout stacked.
		expect(input.instructions).toContain(
			'Phone target: designs/pages/HubListsPage/phone.html is its own layout'
		);
		// The page composes its built sections; it does not redraw them.
		expect(input.instructions).toContain(
			'- HubListsHeader: packages/hub/src/components/planning-collaboration/HubListsHeader.svelte'
		);
		// The worker refuses any write outside the module and its test, so the brief names exactly those.
		expect(input.instructions).toContain(
			`Write only ${target} and ${page.test}; the task refuses any other file.`
		);
		expect(input.instructions).toContain('Build from this contract and the design crop only');
	});
});

describe('build part briefs', () => {
	test('a shared component brief carries its crop, children and contract, not the page', () => {
		const plan = buildPlanFixture();
		const built = build();
		const row = built.parts[1];
		const input = taskInputSchema.parse(buildTaskInput(plan, built, row, 'hub.list-row'));
		expect(input.title).toBe('Build component ListRow');
		expect(input.wantedContract?.responsibility).toBe('List row: One list');
		expect(input.instructions).toContain(
			'- Pill: packages/hub/src/components/shared-primitives/Pill.svelte'
		);
		expect(input.instructions).toContain('Plan decision: adapt');
		expect(input.instructions).not.toContain('Phone target');
		const pill = taskInputSchema.parse(buildTaskInput(plan, built, built.parts[0], 'hub.pill'));
		expect(pill.instructions).toContain(`Design crop: ${plan.folder}/shared-1.png`);
		expect(pill.instructions).toContain('Composes: none');
		// A part takes what it shows as props, so the part that composes it can pass real data.
		expect(pill.instructions).toContain('Take every value it shows as a typed prop');
		expect(pill.instructions).toContain('packages/reports/src/lib/styles/app-tokens.css');
	});

	test('a workspace test runs through its own test entrypoint, a root test under Vitest', () => {
		expect(checkArgv('test/routes/a.test.ts')).toEqual([
			'bun',
			'x',
			'vitest',
			'run',
			'test/routes/a.test.ts'
		]);
	});
});

describe('MOCK build runner', () => {
	test('is off unless asked for and refused in production', () => {
		expect(mockTaskRunner(['a.test.ts'], {})).toBeUndefined();
		expect(() =>
			mockTaskRunner(['a.test.ts'], { HARNESS_BUILD_MOCK_RUNNER: '1', NODE_ENV: 'production' })
		).toThrow('refused in production');
	});
});
