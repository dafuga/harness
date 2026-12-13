// @harness-uid u_kw7hf3onif
import type { DomainFactoryInput } from './domainFactoryInputs.types';

export const needsYouDomainFactoryInput: DomainFactoryInput = {
	domain: 'NeedsYou',
	factory: 'NeedsYouFactory',
	summary:
		'Lists open structured asks, presents tappable options, submits answers and reads the answer receipt.',
	consumers: ['packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte'],
	supersedes: ['NeedsYouAnswerFactory'],
	notes: ['Confirm-kind asks (deploy, money, secret) need confirmation before any answer is sent.'],
	steps: [
		{
			id: 'read-open-asks',
			port: 'asks',
			apiRequest: 'GET /api/hub-home',
			mock: 'fixture',
			label: 'List open asks from snapshot.openAsks, oldest first.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:serveHubHome',
			client: 'packages/hub/src/built/runtime/needsLiveRuntime.ts',
			inputs: ['snapshot'],
			outputs: ['asks']
		},
		{
			id: 'read-overview-asks',
			port: 'asks',
			apiRequest: 'GET /api/tracker-overview',
			mock: 'fixture',
			label: 'Read the tracker overview asks for the same open questions.',
			server:
				'packages/hub/src/routes/api/tracker-overview/trackerOverviewPolicy.ts:serveTrackerOverview',
			client: 'packages/hub/src/routes/tracker-overview/overviewClient.ts',
			inputs: ['overview'],
			outputs: ['asks']
		},
		{
			id: 'present-ask',
			port: 'ask',
			apiRequest: 'local only',
			mock: 'local-fake',
			label: 'Present ask title, question and two to four options; flag confirm kinds.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte',
			inputs: ['ask'],
			outputs: ['present']
		},
		{
			id: 'submit-answer',
			port: 'receipt',
			apiRequest: 'POST /api/hub-home/chat',
			mock: 'fixture',
			label: 'Submit the recommended tappable answer as a typed chat request.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:browserChat',
			client: 'packages/hub/src/built/runtime/needsLiveSubmit.ts',
			inputs: ['itemId', 'option'],
			outputs: ['receipt']
		},
		{
			id: 'submit-other-answer',
			port: 'receipt',
			apiRequest: 'POST /api/hub-home/chat',
			mock: 'fixture',
			label: 'Submit a free-text different answer as a typed chat request.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:browserChat',
			client: 'packages/hub/src/built/runtime/needsLiveSubmit.ts',
			inputs: ['itemId', 'text'],
			outputs: ['receipt']
		},
		{
			id: 'read-answer-receipt',
			port: 'receipt',
			apiRequest: 'GET /api/hub-home/chat',
			mock: 'fixture',
			label: 'Read the chat receipt by id after an answer or message.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:browserChat',
			client: 'packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts',
			inputs: ['id'],
			outputs: ['receipt']
		}
	]
};
