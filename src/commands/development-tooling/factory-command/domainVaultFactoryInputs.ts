// @harness-uid u_kw7hf3onif
import type { DomainFactoryInput } from './domainFactoryInputs.types';

export const vaultDomainFactoryInput: DomainFactoryInput = {
	domain: 'Vault',
	factory: 'VaultFactory',
	summary:
		'Reads strictly redacted vault request summaries from the tracker overview and opens native review; never exposes secrets.',
	consumers: ['packages/reports/src/built/pages/HubVaultPage.svelte'],
	supersedes: ['VaultFactory', 'VaultRequestsFactory'],
	notes: [
		'No route returns credential values; mail sign-in, calendar link and log export are typed local requests only.'
	],
	steps: [
		{
			id: 'read-requests',
			port: 'task',
			apiRequest: 'GET /api/tracker-overview',
			mock: 'fixture',
			label: 'Read redacted request summaries: agent, task label, status, time, safe outcome.',
			server:
				'packages/hub/src/routes/api/tracker-overview/trackerOverviewPolicy.ts:serveTrackerOverview',
			client: 'packages/hub/src/routes/tracker-overview/overviewClient.ts',
			inputs: ['overview'],
			outputs: ['requests']
		},
		{
			id: 'filter-requests',
			port: 'requests',
			apiRequest: 'local only',
			mock: 'fixture',
			label: 'Split requests into pending and history without reading bodies.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubVaultPage.svelte',
			inputs: ['requests', 'filter'],
			outputs: ['requests']
		},
		{
			id: 'present-request',
			port: 'request',
			apiRequest: 'local only',
			mock: 'local-fake',
			label: 'Present one redacted request label, status and time for review.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubVaultPage.svelte',
			inputs: ['request'],
			outputs: ['present']
		},
		{
			id: 'open-native-request',
			port: 'launch',
			apiRequest: 'local only',
			mock: 'local-fake',
			label: 'Launch the native review for one request; never fetch secret values.',
			server: 'client launcher (no server call)',
			client: 'packages/reports/src/built/pages/HubVaultPage.svelte',
			inputs: ['requestId'],
			outputs: ['launch']
		},
		{
			id: 'sign-in-to-mail',
			port: 'signInToMailRequest',
			apiRequest: 'local only',
			mock: 'local-fake',
			label: 'Produce the typed Mail sign-in request locally; hold no credentials.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubVaultPage.svelte',
			inputs: ['request'],
			outputs: ['signInToMailRequest']
		},
		{
			id: 'link-calendar',
			port: 'linkCalendarRequest',
			apiRequest: 'local only',
			mock: 'local-fake',
			label: 'Produce the typed calendar-link request locally.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubVaultPage.svelte',
			inputs: ['request'],
			outputs: ['linkCalendarRequest']
		},
		{
			id: 'export-service-log',
			port: 'exportServiceLogRequest',
			apiRequest: 'local only',
			mock: 'local-fake',
			label: 'Produce the typed service-log export request locally.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubVaultPage.svelte',
			inputs: ['request'],
			outputs: ['exportServiceLogRequest']
		}
	]
};
