// @harness-uid u_kw7hf3onif
import type { DomainFactoryInput } from './domainFactoryInputs.types';

export const explorerDomainFactoryInput: DomainFactoryInput = {
	domain: 'Explorer',
	factory: 'ExplorerFactory',
	summary:
		'Reads project parts, registry, entity, history and source at one pinned commit through the projects API.',
	consumers: [
		'packages/reports/src/built/pages/HubProjectDetailPage.svelte',
		'packages/reports/src/lib/explorer-ui/stores/sourceReader.svelte.ts'
	],
	supersedes: ['ProjectDetailFactory parts reads'],
	notes: [
		'Every read pins one 40-hex commit; refusals reject and nothing is synthesized client-side.'
	],
	steps: [
		{
			id: 'read-parts-overview',
			port: 'overview',
			apiRequest: 'GET /api/projects/:projectId/parts/overview',
			mock: 'fixture',
			label: 'Read the parts overview counts at the pinned commit.',
			server:
				'packages/hub/src/routes/api/[...path]/hub-api-controller/HubApiController.ts:readParts',
			client:
				'packages/hub/src/components/projects-sessions/hubProjectPartsClient.ts:readPartsOverview',
			inputs: ['projectId', 'commit'],
			outputs: ['overview']
		},
		{
			id: 'read-parts-list',
			port: 'parts',
			apiRequest: 'GET /api/projects/:projectId/parts/:kind',
			mock: 'fixture',
			label: 'List pages, components or factories at the pinned commit.',
			server:
				'packages/hub/src/routes/api/[...path]/hub-api-controller/HubApiController.ts:readParts',
			client:
				'packages/hub/src/components/projects-sessions/hubProjectPartsClient.ts:readPartsList',
			inputs: ['projectId', 'kind', 'commit'],
			outputs: ['parts']
		},
		{
			id: 'read-part-detail',
			port: 'part',
			apiRequest: 'GET /api/projects/:projectId/parts/:kind/:partId',
			mock: 'fixture',
			label: 'Read one part detail matched against the derived index.',
			server:
				'packages/hub/src/routes/api/[...path]/hub-api-controller/HubApiController.ts:readParts',
			client:
				'packages/hub/src/components/projects-sessions/hubProjectPartsClient.ts:readPartsDetail',
			inputs: ['projectId', 'kind', 'partId', 'commit'],
			outputs: ['part']
		},
		{
			id: 'read-registry',
			port: 'registry',
			apiRequest: 'GET /api/projects/:projectId/registry',
			mock: 'fixture',
			label: 'Read the unit registry projection at the pinned commit.',
			server:
				'packages/hub/src/routes/api/[...path]/hub-api-controller/HubApiController.ts:readProject',
			client: 'packages/reports/src/lib/explorer-ui/stores/sourceReader.svelte.ts',
			inputs: ['projectId', 'commit'],
			outputs: ['registry']
		},
		{
			id: 'read-entity',
			port: 'entity',
			apiRequest: 'GET /api/projects/:projectId/entity',
			mock: 'fixture',
			label: 'Read one entity contract from the projection.',
			server:
				'packages/hub/src/routes/api/[...path]/hub-api-controller/HubApiController.ts:readEntity',
			client: 'packages/reports/src/lib/explorer-ui/stores/sourceReader.svelte.ts',
			inputs: ['projectId', 'entityId', 'commit'],
			outputs: ['entity']
		},
		{
			id: 'read-history',
			port: 'history',
			apiRequest: 'GET /api/projects/:projectId/history',
			mock: 'fixture',
			label: 'Read paged entity history at the pinned commit.',
			server:
				'packages/hub/src/routes/api/[...path]/hub-api-controller/HubApiController.ts:readEntity',
			client: 'packages/reports/src/lib/explorer-ui/stores/sourceReader.svelte.ts',
			inputs: ['projectId', 'entityId', 'commit', 'page'],
			outputs: ['history']
		},
		{
			id: 'read-source',
			port: 'source',
			apiRequest: 'GET /api/projects/:projectId/source',
			mock: 'fixture',
			label: 'Read source text for one entity at the pinned commit.',
			server:
				'packages/hub/src/routes/api/[...path]/hub-api-controller/HubApiController.ts:readEntity',
			client: 'packages/reports/src/lib/explorer-ui/stores/sourceReader.svelte.ts',
			inputs: ['projectId', 'entityId', 'commit'],
			outputs: ['source']
		},
		{
			id: 'present-part',
			port: 'part',
			apiRequest: 'local only',
			mock: 'local-fake',
			label: 'Format one part summary name, kind and state labels.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubProjectDetailPage.svelte',
			inputs: ['part'],
			outputs: ['present']
		}
	]
};
