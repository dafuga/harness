// @harness-uid u_kw7hf3onif
import type { DomainFactoryInput } from './domainFactoryInputs.types';

export const projectsDomainFactoryInput: DomainFactoryInput = {
	domain: 'Projects',
	factory: 'ProjectsFactory',
	summary:
		'Lists, creates and reads hosted projects, members, invitations and comments through the projects API.',
	consumers: [
		'packages/reports/src/built/pages/HubProjectsPage.svelte',
		'packages/reports/src/built/pages/HubProjectDetailPage.svelte',
		'packages/hub/src/components/projects-sessions/ProjectCreate.svelte'
	],
	supersedes: ['HubProjectsPageFactory', 'ProjectDetailFactory'],
	notes: [
		'Project parts reads belong to Explorer; runs/plans/approve/changes mutations are denied 403 by the server.'
	],
	steps: [
		{
			id: 'list-projects',
			port: 'projects',
			apiRequest: 'GET /api/projects',
			mock: 'fixture',
			label: 'List projects visible to the signed-in actor.',
			server:
				'packages/hub/src/routes/api/[...path]/hub-api-controller/HubApiController.ts:listProjects',
			client: 'packages/hub/src/routes/browserProjects.ts:list',
			inputs: ['actor'],
			outputs: ['projects']
		},
		{
			id: 'create-project',
			port: 'project',
			apiRequest: 'POST /api/projects',
			mock: 'fixture',
			label: 'Create a project from a server-listed repository id.',
			server:
				'packages/hub/src/routes/api/[...path]/hub-api-controller/HubApiController.ts:collection',
			client: 'packages/hub/src/routes/browserProjects.ts:create',
			inputs: ['name', 'repositoryId'],
			outputs: ['project']
		},
		{
			id: 'read-project',
			port: 'project',
			apiRequest: 'GET /api/projects/:projectId',
			mock: 'fixture',
			label: 'Read one project summary by validated id.',
			server:
				'packages/hub/src/routes/api/[...path]/hub-api-controller/HubApiController.ts:readProject',
			client: 'packages/hub/src/routes/browserProjects.ts:get',
			inputs: ['projectId'],
			outputs: ['project']
		},
		{
			id: 'list-members',
			port: 'members',
			apiRequest: 'GET /api/projects/:projectId/members',
			mock: 'fixture',
			label: 'List members of the project.',
			server:
				'packages/hub/src/routes/api/[...path]/hub-api-controller/HubApiController.ts:readProject',
			client: 'packages/hub/src/routes/browserProjects.ts:members',
			inputs: ['projectId'],
			outputs: ['members']
		},
		{
			id: 'invite-member',
			port: 'invitation',
			apiRequest: 'POST /api/projects/:projectId/invitations',
			mock: 'fixture',
			label: 'Create a viewer, commenter or writer invitation.',
			server:
				'packages/hub/src/routes/api/[...path]/hub-api-controller/HubApiController.ts:invitation',
			client: 'packages/hub/src/routes/browserProjects.ts:invite',
			inputs: ['projectId', 'email', 'role'],
			outputs: ['invitation']
		},
		{
			id: 'accept-invitation',
			port: 'project',
			apiRequest: 'POST /api/projects/:projectId/invitations/:invitationId/accept',
			mock: 'fixture',
			label: 'Accept an invitation with its code.',
			server:
				'packages/hub/src/routes/api/[...path]/hub-api-controller/HubApiController.ts:invitation',
			client: 'packages/hub/src/routes/browserProjects.ts:accept',
			inputs: ['projectId', 'invitationId', 'code'],
			outputs: ['project']
		},
		{
			id: 'remove-member',
			port: 'ok',
			apiRequest: 'DELETE /api/projects/:projectId/members/:memberId',
			mock: 'fixture',
			label: 'Remove one project member by id.',
			server:
				'packages/hub/src/routes/api/[...path]/hub-api-controller/HubApiController.ts:manageMembers',
			client: 'packages/hub/src/routes/browserApi.ts:send',
			inputs: ['projectId', 'memberId'],
			outputs: ['ok']
		},
		{
			id: 'present-project',
			port: 'project',
			apiRequest: 'local only',
			mock: 'local-fake',
			label: 'Format project name, role and execution availability labels.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubProjectsPage.svelte',
			inputs: ['project'],
			outputs: ['present']
		}
	]
};
