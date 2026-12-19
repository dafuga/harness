import { expect, test } from 'vitest';
import { executeFormatTaskRows } from '../../../../../output/built-factories/TasksFactory/steps/format-task-rows/format-task-rows';
import { executePrepareMutations } from '../../../../../output/built-factories/TasksFactory/steps/prepare-mutations/prepare-mutations';

const sampleSections = [
	{
		id: 'important',
		title: 'Important',
		foldable: true,
		collapsed: false,
		tasks: [
			{ id: 'u-ready', title: 'Review checklist', scope: 'Work', status: 'ready' },
			{ id: 'u-needs', title: 'Confirm release', scope: 'Work', status: 'needs-you' },
			{
				id: 'u-question',
				title: 'Pick target',
				scope: 'Work',
				status: 'needs-answer',
				question: 'Ship now?',
				answerOptions: ['Yes', 'No']
			},
			{ id: 'a-working', title: 'Run tests', scope: 'Work', status: 'working' },
			{ id: 'a-blocked', title: 'Wait for CI', scope: 'Work', status: 'blocked' },
			{ id: 'a-todo', title: 'Queued cleanup', scope: 'Work', status: 'todo' }
		]
	}
];

test('TasksFactory format-task-rows sets showDone only for user-actionable tasks and keeps Follow up', async () => {
	const formatted = await executeFormatTaskRows({ sections: sampleSections });
	const rows = formatted['formatted-rows'] as Array<Record<string, unknown>>;
	const byId = new Map(rows.map((r) => [String(r.id), r]));

	expect(byId.get('u-ready')!.showDone).toBe(true);
	expect(byId.get('u-needs')!.showDone).toBe(true);
	expect(byId.get('u-question')!.showDone).toBe(false);
	expect(byId.get('a-working')!.showDone).toBe(false);
	expect(byId.get('a-blocked')!.showDone).toBe(false);
	expect(byId.get('a-todo')!.showDone).toBe(false);
	for (const row of rows) expect(row.hasFollowUpAction).toBe(true);
});

test('TasksFactory prepare-mutations allows Done on user tasks, keeps Follow up, and refuses Done on agent/blocked/todo/question rows', async () => {
	const formatted = await executeFormatTaskRows({ sections: sampleSections });
	const rows = formatted['formatted-rows'] as Array<Record<string, unknown>>;
	const noopDeps = { tasks: async () => ({}) };

	const allowed = await executePrepareMutations(
		{ 'formatted-rows': rows, 'user-actions': [{ type: 'done', taskId: 'u-ready' }] },
		noopDeps
	);
	expect(allowed['prepared-mutations']).toHaveLength(1);

	const followUp = await executePrepareMutations(
		{
			'formatted-rows': rows,
			'user-actions': [{ type: 'follow-up', taskId: 'a-blocked', text: 'Check CI status' }]
		},
		noopDeps
	);
	expect(followUp['prepared-mutations']).toHaveLength(1);

	for (const blockedId of ['a-working', 'a-blocked', 'a-todo', 'u-question']) {
		await expect(
			executePrepareMutations(
				{ 'formatted-rows': rows, 'user-actions': [{ type: 'done', taskId: blockedId }] },
				noopDeps
			)
		).rejects.toMatchObject({ code: 'DONE_NOT_ELIGIBLE' });
	}
});
