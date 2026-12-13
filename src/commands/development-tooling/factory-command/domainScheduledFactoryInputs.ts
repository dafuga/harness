// @harness-uid u_kw7hf3onif
import type { DomainFactoryInput } from './domainFactoryInputs.types';

export const scheduledDomainFactoryInput: DomainFactoryInput = {
	domain: 'Scheduled',
	factory: 'ScheduledFactory',
	summary:
		'Reads scheduled and overdue runs from the home snapshot, filters by source, and opens run chat.',
	consumers: ['packages/reports/src/built/pages/HubScheduledPage.svelte'],
	supersedes: ['HubScheduledPageFactory', 'SyncFactory'],
	notes: [
		'SyncFactory load-v1 was a settings-shaped duplicate; live sync stays on /api/sync/v1/live.'
	],
	steps: [
		{
			id: 'read-scheduled',
			port: 'runs',
			apiRequest: 'GET /api/hub-home',
			mock: 'fixture',
			label: 'Read scheduled runs plus overdue runs with when-due state.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:serveHubHome',
			client: 'packages/hub/src/components/projects-sessions/hubHomeClient.ts:readHome',
			inputs: ['snapshot'],
			outputs: ['runs']
		},
		{
			id: 'filter-schedule',
			port: 'runs',
			apiRequest: 'local only',
			mock: 'fixture',
			label: 'Filter runs by All, Tracker or Claude source.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubScheduledPage.svelte',
			inputs: ['runs', 'filter'],
			outputs: ['runs']
		},
		{
			id: 'present-run',
			port: 'run',
			apiRequest: 'local only',
			mock: 'local-fake',
			label: 'Format run title, time, agent, machine and recurrence labels.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubScheduledPage.svelte',
			inputs: ['run'],
			outputs: ['present']
		},
		{
			id: 'count-runs',
			port: 'count',
			apiRequest: 'local only',
			mock: 'local-fake',
			label: 'Count runs in the selected filter for the page summary.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubScheduledPage.svelte',
			inputs: ['runs'],
			outputs: ['count']
		},
		{
			id: 'open-run-chat',
			port: 'chat',
			apiRequest: 'POST /api/hub-home/chat',
			mock: 'fixture',
			label: 'Open chat for a scheduled run with a typed HomeChatInput request.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:browserChat',
			client: 'packages/hub/src/components/projects-sessions/hubHomeReads.ts:hubHomeReads.chat',
			inputs: ['message'],
			outputs: ['receipt']
		}
	]
};
