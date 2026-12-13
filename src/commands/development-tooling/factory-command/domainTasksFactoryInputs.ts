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
		taskOperation({
			id: 'read-tasks',
			port: 'tasks',
			apiRequest: 'GET /api/tasks',
			label:
				'List a page of task summaries for the signed-in owner, ordered by update time and id.',
			inputs: ['cursor?', 'limit?', 'status?'],
			outputs: ['tasks', 'nextCursor']
		}),
		taskOperation({
			id: 'read-task-detail',
			port: 'taskDetail',
			apiRequest: 'GET /api/tasks/:id',
			label: 'Read one task and its latest note. Return 404 for missing or inaccessible tasks.',
			inputs: ['taskId'],
			outputs: ['task', 'latestNote']
		}),
		taskOperation({
			id: 'control-task',
			port: 'controlled',
			apiRequest: 'POST /api/tasks/:id/control',
			label:
				'Validate current task assignment and request an idempotent agent control change. Return a queued receipt, never claim application.',
			inputs: ['taskId', 'action', 'requestId'],
			outputs: ['receipt']
		}),
		taskOperation({
			id: 'open-task-chat',
			port: 'chat',
			apiRequest: 'POST /api/tasks/:id/chat',
			label:
				'Verify current task assignment and queue a message for the assigned agent with an idempotency key.',
			inputs: ['taskId', 'message', 'requestId'],
			outputs: ['receipt']
		})
	]
};
type TaskStep = DomainFactoryInput['steps'][number];
function taskOperation(step: Omit<TaskStep, 'server' | 'client' | 'mock' | 'proposal'>): TaskStep {
	const { id, port } = step;
	let queue = '';
	if (id === 'control-task') queue = ' + proposed hub_task_control outbox';
	if (id === 'open-task-chat') queue = ' + existing hub_home_chat';
	return {
		...step,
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
