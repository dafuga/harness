// @harness-uid u_kw7hf3onif
import type { DomainFactoryInput } from './domainFactoryInputs.types';

export const tasksDomainFactoryInput: DomainFactoryInput = {
	domain: 'Tasks',
	factory: 'TasksFactory',
	summary:
		'Lists tracker tasks and one task detail from the owner home snapshot, opens chat and control.',
	consumers: [
		'packages/reports/src/built/pages/HubTasksPage.svelte',
		'packages/reports/src/built/pages/HubTaskDetailPage.svelte'
	],
	supersedes: ['HubTasksPageFactory', 'TaskDetailFactory'],
	notes: ['DOM-label steps such as checkTabletLayout are retired, not carried over.'],
	steps: [
		{
			id: 'read-tasks',
			port: 'tasks',
			apiRequest: 'GET /api/hub-home',
			mock: 'fixture',
			label: 'List tracker tasks from the owner home snapshot; validate itemId and title.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:serveHubHome',
			client: 'packages/hub/src/components/projects-sessions/hubHomeClient.ts:readHome',
			inputs: ['snapshot'],
			outputs: ['tasks']
		},
		{
			id: 'present-task',
			port: 'task',
			apiRequest: 'local only',
			mock: 'local-fake',
			label: 'Format one task title, project, status and machine label for its tile.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubTasksPage.svelte',
			inputs: ['task'],
			outputs: ['tile']
		},
		{
			id: 'open-task',
			port: 'navigate',
			apiRequest: 'local only',
			mock: 'local-fake',
			label: 'Navigate only to the task validated /tasks/:id route.',
			server: 'client route /tasks/:id',
			client: 'packages/reports/src/built/pages/HubTasksPage.svelte',
			inputs: ['taskId'],
			outputs: ['route']
		},
		{
			id: 'read-task-detail',
			port: 'taskDetail',
			apiRequest: 'local only',
			mock: 'fixture',
			label: 'Read current work and latest note from the snapshot agent row for the task.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:serveHubHome',
			client: 'packages/hub/src/components/projects-sessions/hubHomeClient.ts:readHome',
			inputs: ['snapshot', 'taskId'],
			outputs: ['currentWork', 'latestNote']
		},
		{
			id: 'open-task-chat',
			port: 'chat',
			apiRequest: 'POST /api/hub-home/chat',
			mock: 'fixture',
			label: 'Open task chat with a typed HomeChatInput message request.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:browserChat',
			client: 'packages/hub/src/components/projects-sessions/hubHomeReads.ts:hubHomeReads.chat',
			inputs: ['message'],
			outputs: ['receipt']
		},
		{
			id: 'control-task',
			port: 'controlled',
			apiRequest: 'POST /api/hub-home/agents',
			mock: 'fixture',
			label: 'Request the agent control change for the task agent id.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:browserAgents',
			client: 'packages/hub/src/components/projects-sessions/HubHome.svelte',
			inputs: ['agentId'],
			outputs: ['controlled']
		}
	]
};
