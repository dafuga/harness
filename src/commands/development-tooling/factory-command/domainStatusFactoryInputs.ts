// @harness-uid u_kw7hf3onif
import type { DomainFactoryInput } from './domainFactoryInputs.types';

export const statusDomainFactoryInput: DomainFactoryInput = {
	domain: 'Status',
	factory: 'StatusFactory',
	summary:
		'Reports computers and quota: linked hosts, live machine rows, subscription limits and fleet usage.',
	consumers: [
		'packages/hub/src/components/accounts-access/LinkedComputers.svelte',
		'packages/reports/src/built/pages/HubSettingsPage.svelte',
		'packages/hub/src/routes/tracker-overview/+page.svelte'
	],
	supersedes: ['HomeFactory', 'HubhomeFactory', 'SyncFactory'],
	notes: ['Quota reads are snapshot-carried; no separate quota route exists and none is invented.'],
	steps: [
		{
			id: 'read-computers',
			port: 'computers',
			apiRequest: 'GET /api/remote/hosts',
			mock: 'fixture',
			label: 'List computers registered for the signed-in owner.',
			server:
				'packages/hub/src/routes/api/[...path]/hub-api-controller/HubRemoteController.ts:computers',
			client: 'packages/hub/src/components/accounts-access/LinkedComputers.svelte',
			inputs: ['owner'],
			outputs: ['computers']
		},
		{
			id: 'read-quota',
			port: 'quota',
			apiRequest: 'GET /api/hub-home',
			mock: 'fixture',
			label: 'Read subscription limits, credits, history and fleet quota usage.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:serveHubHome',
			client: 'packages/hub/src/components/projects-sessions/hubHomeClient.ts:readHome',
			inputs: ['snapshot'],
			outputs: ['quota', 'quotaUsage']
		},
		{
			id: 'read-overview-status',
			port: 'status',
			apiRequest: 'GET /api/tracker-overview',
			mock: 'fixture',
			label: 'Read tracker overview machine and project status rows.',
			server:
				'packages/hub/src/routes/api/tracker-overview/trackerOverviewPolicy.ts:serveTrackerOverview',
			client: 'packages/hub/src/routes/tracker-overview/overviewClient.ts',
			inputs: ['overview'],
			outputs: ['status']
		},
		{
			id: 'present-computer',
			port: 'computer',
			apiRequest: 'local only',
			mock: 'local-fake',
			label: 'Format computer name, online state, generation and client labels.',
			server: 'client derivation (no server call)',
			client: 'packages/hub/src/components/accounts-access/LinkedComputers.svelte',
			inputs: ['computer'],
			outputs: ['present']
		},
		{
			id: 'present-quota',
			port: 'quota',
			apiRequest: 'local only',
			mock: 'local-fake',
			label: 'Format provider, plan, limits left and reset times for display.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubSettingsPage.svelte',
			inputs: ['quota'],
			outputs: ['present']
		}
	]
};
