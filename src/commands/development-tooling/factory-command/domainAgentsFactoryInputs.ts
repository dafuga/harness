// @harness-uid u_kw7hf3onif
import type { DomainFactoryInput } from './domainFactoryInputs.types';

export const agentsDomainFactoryInput: DomainFactoryInput = {
	domain: 'Agents',
	factory: 'AgentsFactory',
	summary:
		'Reads agent rows and messages from the home snapshot, opens agent chat and requests agent control.',
	consumers: ['packages/reports/src/built/pages/HubAgentsPage.svelte'],
	supersedes: ['AgentsFactory page steps'],
	notes: [
		'Project execution stays on POST /api/projects/:projectId/agent (HubAgentController); no browser caller invented.'
	],
	steps: [
		{
			id: 'read-agents',
			port: 'agents',
			apiRequest: 'GET /api/hub-home',
			mock: 'fixture',
			label: 'Read agent rows with state, sessions, tasks and messages.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:serveHubHome',
			client: 'packages/hub/src/components/projects-sessions/hubHomeClient.ts:readHome',
			inputs: ['snapshot'],
			outputs: ['agents']
		},
		{
			id: 'present-agent',
			port: 'agent',
			apiRequest: 'local only',
			mock: 'local-fake',
			label: 'Format agent name, task, machine and model labels.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubAgentsPage.svelte',
			inputs: ['agent'],
			outputs: ['present']
		},
		{
			id: 'present-agent-state',
			port: 'state',
			apiRequest: 'local only',
			mock: 'local-fake',
			label: 'Map agent state needs-you, working, idle or offline for display.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubAgentsPage.svelte',
			inputs: ['agent'],
			outputs: ['state']
		},
		{
			id: 'read-agent-messages',
			port: 'messages',
			apiRequest: 'local only',
			mock: 'fixture',
			label: 'Read the agent snapshot messages in order for its detail.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:serveHubHome',
			client: 'packages/hub/src/components/projects-sessions/hubHomeClient.ts:readHome',
			inputs: ['agent'],
			outputs: ['messages']
		},
		{
			id: 'open-agent-chat',
			port: 'chat',
			apiRequest: 'POST /api/hub-home/chat',
			mock: 'fixture',
			label: 'Message the live agent run with a typed HomeChatInput request.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:browserChat',
			client: 'packages/hub/src/components/projects-sessions/hubHomeReads.ts:hubHomeReads.chat',
			inputs: ['agentId', 'itemId', 'runId', 'id', 'text'],
			outputs: ['request']
		},
		{
			id: 'control-agent',
			port: 'controlled',
			apiRequest: 'POST /api/hub-home/agents',
			mock: 'fixture',
			label: 'Request the control change for the agent id.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:browserAgents',
			client: 'packages/hub/src/components/projects-sessions/HubHome.svelte',
			inputs: ['agentId'],
			outputs: ['controlled']
		}
	]
};
