// @harness-uid u_kw7hf3onif
import type { DomainFactoryInput } from './domainFactoryInputs.types';

export const plansDomainFactoryInput: DomainFactoryInput = {
	domain: 'Plans',
	factory: 'PlansFactory',
	summary:
		'Reads plan rows and steps from the home snapshot and counts plan progress for the plans page.',
	consumers: ['packages/reports/src/built/pages/HubPlansPage.svelte'],
	supersedes: ['PlansFactory load-count4', 'HubPlansPageFactory'],
	notes: [
		'Hosted plan mutation is denied 403; createPlan exists only via the project agent executor.'
	],
	steps: [
		{
			id: 'read-plans',
			port: 'plans',
			apiRequest: 'GET /api/hub-home',
			mock: 'fixture',
			label: 'Read plan rows with state, stage, totals and steps.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:serveHubHome',
			client: 'packages/hub/src/components/projects-sessions/hubHomeClient.ts:readHome',
			inputs: ['snapshot'],
			outputs: ['plans']
		},
		{
			id: 'present-plan',
			port: 'plan',
			apiRequest: 'local only',
			mock: 'local-fake',
			label: 'Format plan title, project, state and updated labels.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubPlansPage.svelte',
			inputs: ['plan'],
			outputs: ['present']
		},
		{
			id: 'count-plan-steps',
			port: 'count',
			apiRequest: 'local only',
			mock: 'local-fake',
			label: 'Count done steps against the plan total.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubPlansPage.svelte',
			inputs: ['plan'],
			outputs: ['count']
		},
		{
			id: 'read-plan-steps',
			port: 'steps',
			apiRequest: 'local only',
			mock: 'fixture',
			label: 'Read the plan step rows with done flags in order.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:serveHubHome',
			client: 'packages/hub/src/components/projects-sessions/hubHomeClient.ts:readHome',
			inputs: ['plan'],
			outputs: ['steps']
		},
		{
			id: 'open-plan',
			port: 'navigate',
			apiRequest: 'local only',
			mock: 'local-fake',
			label: 'Navigate only to the plan validated /plans/:id route.',
			server: 'client route /plans/:id',
			client: 'packages/reports/src/built/pages/HubPlansPage.svelte',
			inputs: ['planId'],
			outputs: ['route']
		}
	]
};
