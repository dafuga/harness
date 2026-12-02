import { describe, expect, test } from 'vitest';
import { taskInputSchema } from '../../../src/repositories/agents-providers/module-task-repository/taskSchemas';
import {
	buildTaskInput,
	checkArgv
} from '../../../src/commands/development-tooling/build-command/buildTaskInput';
import { newTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import { mockTaskRunner } from '../../../src/commands/development-tooling/build-command/mockTaskRunner';
import { buildPlanFixture } from './buildTaskFixture';

describe('build task input', () => {
	const target = 'packages/hub/src/routes/lists/+page.svelte';

	test('a planned page becomes a task the queue accepts', () => {
		const plan = buildPlanFixture();
		const build = newTaskBuild('zv81my49pj', plan, target, {
			codeModel: 'claude-opus-5-5',
			intelligence: 'high'
		});
		expect(build).toMatchObject({
			test: 'packages/hub/test/routes/hub-lists-page.test.ts',
			feature: 'build-zv81my49pj',
			task: 'build-zv81my49pj-hub-lists-page',
			worker: 'build-zv81my49pj'
		});
		const input = taskInputSchema.parse(buildTaskInput(plan, build, 'hub.page.lists'));
		expect(input).toMatchObject({
			module: 'hub.page.lists',
			model: 'claude-opus-5-5',
			intelligence: 'high',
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
		expect(input.wantedContract?.responsibility).toContain('Header, Lists table');
		expect(input.instructions).toContain(`${plan.folder}/plan.md`);
		expect(input.instructions).toContain('designs/pages/HubListsPage/desktop.html');
		expect(input.instructions).toContain('- Pill: Status chip');
		// The worker refuses any write outside the module and its test, so the brief names exactly those.
		expect(input.instructions).toContain(
			`Write only ${target} and ${build.test}; the task refuses any other file.`
		);
		expect(input.instructions).not.toMatch(/private components|beside it/);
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
