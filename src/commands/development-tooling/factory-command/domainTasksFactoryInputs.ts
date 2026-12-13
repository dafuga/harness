// @harness-uid u_kw7hf3onif
import type { DomainFactoryInput } from './domainFactoryInputs.types';

export const tasksDomainFactoryInput: DomainFactoryInput = {
	domain: 'Tasks',
	factory: 'TasksFactory',
	summary: 'Task operations use dedicated endpoints and TasksData directly.',
	consumers: [
		'packages/reports/src/built/pages/HubTasksPage.svelte',
		'packages/reports/src/built/pages/HubTaskDetailPage.svelte'
	],
	supersedes: ['HubTasksPageFactory', 'TaskDetailFactory'],
	notes: ['DOM-label steps such as checkTabletLayout are retired, not carried over.'],
	steps: [
		taskOperation(
			'read-tasks',
			'tasks',
			'GET /api/tasks',
			'List a page of task summaries for the signed-in owner, ordered by update time and id.',
			['cursor?', 'limit?', 'status?'],
			['tasks', 'nextCursor']
		),
		taskOperation(
			'read-task-detail',
			'taskDetail',
			'GET /api/tasks/:id',
			'Read one task and its latest note. Return 404 for missing or inaccessible tasks.',
			['taskId'],
			['task', 'latestNote']
		),
		taskOperation(
			'control-task',
			'controlled',
			'POST /api/tasks/:id/control',
			'Validate current task assignment and request an idempotent agent control change. Return a queued receipt, never claim application.',
			['taskId', 'action', 'requestId'],
			['receipt']
		),
		taskOperation(
			'open-task-chat',
			'chat',
			'POST /api/tasks/:id/chat',
			'Verify current task assignment and queue a message for the assigned agent with an idempotency key.',
			['taskId', 'message', 'requestId'],
			['receipt']
		)
	]
};
function taskOperation(
	id: string,
	port: string,
	apiRequest: string,
	label: string,
	inputs: string[],
	outputs: string[]
): DomainFactoryInput['steps'][number] {
	const queue =
		id === 'control-task'
			? ' + proposed hub_task_control outbox'
			: id === 'open-task-chat'
				? ' + existing hub_home_chat'
				: '';
	return {
		id,
		port,
		apiRequest,
		label,
		inputs,
		outputs,
		mock: 'fixture',
		server: 'Proposed TasksData.' + port,
		client: 'Proposed task client.' + port,
		proposal: {
			storage: 'D1 hub_tasks (proposed)' + queue,
			prerequisite:
				'Migration and owner-scoped sync of allowed fields from Tracker items and latest item_notes. Require fresh assignment for writes.'
		}
	};
}
