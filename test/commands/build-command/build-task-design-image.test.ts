import { describe, expect, test } from 'vitest';
import { buildTaskInput } from '../../../src/commands/development-tooling/build-command/buildTaskInput';
import { newTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import { taskInputSchema } from '../../../src/repositories/agents-providers/module-task-repository/taskSchemas';
import { buildPlanFixture } from './buildTaskFixture';

const plan = buildPlanFixture();
const built = newTaskBuild('zv81my49pj', plan, 'packages/hub/src/routes/lists/+page.svelte', {
	codeModel: 'claude-haiku-5-5',
	intelligence: 'medium',
	exists: () => false
});
const input = (name: string) => {
	const part = built.parts.find((row) => row.name === name)!;
	return { part, task: buildTaskInput(plan, built, part, { module: 'hub.part' }) };
};

describe('the design crop of a part goes to its coder as a picture', () => {
	test('the task names the committed crop, beside the path the brief gives', () => {
		const { part, task } = input('Pill');
		expect(part.image).toBe('shared-1.png');
		expect(task.designImages).toEqual([`${plan.folder}/shared-1.png`]);
		expect(task.instructions).toContain(`Design crop: ${plan.folder}/shared-1.png`);
	});

	test('the queue accepts it, and the contract hash does not depend on it', () => {
		const { task } = input('Pill');
		expect(taskInputSchema.parse(task).designImages).toEqual(task.designImages);
		const without: Partial<typeof task> = { ...task };
		delete without.designImages;
		expect(taskInputSchema.parse(without).wantedContract).toEqual(task.wantedContract);
	});

	test('a part with no crop names no picture', () => {
		const part = { ...built.parts[0], image: undefined };
		const task = buildTaskInput(plan, built, part, { module: 'hub.part' });
		expect(task.designImages ?? []).toEqual([]);
	});
});
